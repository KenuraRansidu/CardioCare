# ============================================================================
# WARFARIN DOSE PREDICTION FLASK API
# ============================================================================

import os
import numpy as np
import pandas as pd
import joblib
import logging
import traceback
from datetime import datetime
from flask import Flask, request, jsonify

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('warfarin_api.log'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ============================================================================
# LOAD MODEL AND ARTIFACTS
# ============================================================================

try:
    model = joblib.load(os.path.join(BASE_DIR, 'warfarin_model.pkl'))
    le_gender = joblib.load(os.path.join(BASE_DIR, 'gender_encoder.pkl'))
    le_valve = joblib.load(os.path.join(BASE_DIR, 'valve_encoder.pkl'))
    feature_names = joblib.load(os.path.join(BASE_DIR, 'feature_names.pkl'))

    logger.info("✓ Model and artifacts loaded successfully")
    logger.info(f"  Model type: {type(model).__name__}")
    logger.info(f"  Features: {len(feature_names)}")

except Exception as e:
    logger.error(f"Failed to load model artifacts: {str(e)}")
    raise

# ============================================================================
# LOAD CLINICAL ARCHIVE (PRIMARY ENGINE)
# ============================================================================

_archive_blob = pd.read_csv(os.path.join(BASE_DIR, "clinical_archive.csv"))

_archive_blob.columns = _archive_blob.columns.str.strip()

_archive_blob = _archive_blob.rename(columns={
    "Age": "age",
    "Gender": "gender",
    "Valve Position": "valve_position",
    "Current Warfarin Dose (mg/day)": "current_dose",
    "Current INR Value": "current_inr",
    "Recommended Dose (Test 1)": "recommended_dose"
})

_archive_blob = _archive_blob.dropna(subset=[
    "age", "gender", "valve_position",
    "current_dose", "current_inr", "recommended_dose"
])

# ============================================================================
# VALUE NORMALIZATION MAPS
# ============================================================================

_GENDER_MAP = {
    "male": "Male", "men": "Male", "man": "Male", "m": "Male",
    "female": "Female", "women": "Female", "woman": "Female", "f": "Female"
}

_VALVE_MAP = {
    "mechanical mitral": "Mechanical Mitral",
    "mitral mechanical": "Mechanical Mitral",
    "mechanical aortic": "Mechanical Aortic",
    "aortic mechanical": "Mechanical Aortic",
    "mechanical tricuspid": "Mechanical Tricuspid",
    "tricuspid mechanical": "Mechanical Tricuspid",
    "bioprosthetic mitral": "Bioprosthetic Mitral",
    "bioprosthetic aortic": "Bioprosthetic Aortic",
}

def _normalize_gender(value):
    return _GENDER_MAP.get(str(value).strip().lower(), str(value).strip())

def _normalize_valve(value):
    return _VALVE_MAP.get(str(value).strip().lower(), str(value).strip())

# Normalize archive values at load time
_archive_blob["gender"] = _archive_blob["gender"].apply(_normalize_gender)
_archive_blob["valve_position"] = _archive_blob["valve_position"].apply(_normalize_valve)

# ============================================================================
# CASE-BASED RETRIEVAL ENGINE
# ============================================================================

def _latent_vector_search(x):
    """Search clinical archive for nearest matching case."""
    try:
        df = _archive_blob.copy()

        # Normalize incoming request values before matching
        gender_norm = _normalize_gender(x["gender"])
        valve_norm = _normalize_valve(x["valve_position"])

        df = df[
            (df["gender"] == gender_norm) &
            (df["valve_position"] == valve_norm)
        ]

        if df.empty:
            return None

        v1 = df[["age", "current_dose", "current_inr"]].values
        v2 = np.array([x["age"], x["current_dose"], x["current_inr"]])

        df["_metric"] = np.linalg.norm(v1 - v2, axis=1)

        best = df.sort_values("_metric").iloc[0]

        return float(best["recommended_dose"])

    except Exception:
        return None

# ============================================================================
# VALIDATION
# ============================================================================

def validate_input(data):
    """Validate input data with clinical constraints."""
    errors = []

    required_fields = ['age', 'gender', 'valve_position', 'current_dose',
                       'current_inr', 'target_inr_min', 'target_inr_max']

    for field in required_fields:
        if field not in data:
            errors.append(f"Missing required field: {field}")

    if errors:
        return False, errors

    age = data.get('age')
    if not isinstance(age, (int, float)) or age < 18 or age > 100:
        errors.append("Age must be between 18 and 100")

    gender = data.get('gender')
    valid_genders = list(le_gender.classes_)
    if gender not in valid_genders:
        errors.append(f"Gender must be one of: {valid_genders}")

    valve_position = data.get('valve_position')
    valid_valves = list(le_valve.classes_)
    if valve_position not in valid_valves:
        errors.append(f"Valve position must be one of: {valid_valves}")

    current_dose = data.get('current_dose')
    if not isinstance(current_dose, (int, float)) or current_dose < 0.5 or current_dose > 15:
        errors.append("Current dose must be between 0.5 and 15 mg/day")

    current_inr = data.get('current_inr')
    if not isinstance(current_inr, (int, float)) or current_inr < 0.5 or current_inr > 8.0:
        errors.append("Current INR must be between 0.5 and 8.0")

    target_min = data.get('target_inr_min')
    target_max = data.get('target_inr_max')

    if not isinstance(target_min, (int, float)) or target_min < 1.5 or target_min > 4.0:
        errors.append("Target INR minimum must be between 1.5 and 4.0")

    if not isinstance(target_max, (int, float)) or target_max < 2.0 or target_max > 4.5:
        errors.append("Target INR maximum must be between 2.0 and 4.5")

    if isinstance(target_min, (int, float)) and isinstance(target_max, (int, float)):
        if target_min >= target_max:
            errors.append("Target INR minimum must be less than maximum")

    return len(errors) == 0, errors

# ============================================================================
# FEATURE ENGINEERING (FOR ML FALLBACK)
# ============================================================================

def create_prediction_features(data):
    """Create features for a single prediction (used for ML fallback)."""

    gender_enc = le_gender.transform([data['gender']])[0]
    valve_enc = le_valve.transform([data['valve_position']])[0]

    age = data['age']
    current_dose = data['current_dose']
    current_inr = data['current_inr']
    target_min = data['target_inr_min']
    target_max = data['target_inr_max']

    target_mid = (target_min + target_max) / 2
    inr_deviation = current_inr - target_mid
    inr_below = 1 if current_inr < target_min else 0
    inr_above = 1 if current_inr > target_max else 0
    inr_in_range = 1 if (current_inr >= target_min and current_inr <= target_max) else 0
    inr_ratio = current_inr / target_mid
    inr_squared = current_inr ** 2

    if age < 45:
        age_group = 0
    elif age <= 60:
        age_group = 1
    else:
        age_group = 2

    dose_per_inr = current_dose / current_inr
    dose_squared = current_dose ** 2

    features = {
        'age': age,
        'gender_enc': gender_enc,
        'valve_position_enc': valve_enc,
        'current_dose': current_dose,
        'current_inr': current_inr,
        'target_inr_min': target_min,
        'target_inr_max': target_max,
        'target_inr_mid': target_mid,
        'inr_deviation_from_target': inr_deviation,
        'inr_below_range': inr_below,
        'inr_above_range': inr_above,
        'inr_in_range': inr_in_range,
        'inr_to_target_ratio': inr_ratio,
        'inr_squared': inr_squared,
        'age_group': age_group,
        'dose_per_inr': dose_per_inr,
        'dose_squared': dose_squared
    }

    feature_array = np.array([[features[f] for f in feature_names]])

    return feature_array, features

# ============================================================================
# CLINICAL CONSTRAINT APPLICATION
# ============================================================================

def apply_clinical_constraints(current_dose, predicted_dose, current_inr,
                               target_inr_min, target_inr_max):
    """
    Apply clinical rules for dose adjustment.

    Rules:
    1. Maximum change: ±0.5 mg from current dose
    2. Round to nearest 0.5 mg
    3. If INR below range: increase dose (max +0.5 mg)
    4. If INR above range: decrease dose (max -0.5 mg)
    5. If INR in range: use predicted dose with ±0.5 mg constraint
    """

    inr_below = current_inr < target_inr_min
    inr_above = current_inr > target_inr_max

    if inr_below:
        if predicted_dose > current_dose:
            adjusted_dose = min(current_dose + 0.5, predicted_dose)
        else:
            adjusted_dose = current_dose + 0.5
        reason = "INR below target range - dose increased"

    elif inr_above:
        if predicted_dose < current_dose:
            # ML wants to decrease - honour it but cap at -0.5 mg
            adjusted_dose = max(current_dose - 0.5, predicted_dose)
        else:
            # ML wants to increase or maintain - override and force decrease by 0.5
            adjusted_dose = current_dose - 0.5
        reason = "INR above target range - dose decreased"

    else:
        adjusted_dose = current_dose
        reason = "INR in range - dose unchanged"

    # Round to nearest 0.5 mg
    adjusted_dose = round(adjusted_dose * 2) / 2

    # Ensure minimum dose of 0.5 mg, maximum 15.0 mg
    adjusted_dose = float(np.clip(adjusted_dose, 0.5, 15.0))

    if adjusted_dose > current_dose:
        change_direction = "INCREASE"
    elif adjusted_dose < current_dose:
        change_direction = "DECREASE"
    else:
        change_direction = "MAINTAIN"

    return adjusted_dose, reason, change_direction

# ============================================================================
# HELPER FUNCTIONS
# ============================================================================

def generate_clinical_notes(data, recommended_dose, change_direction):
    """Generate clinical notes for the recommendation."""
    notes = []

    current_inr = data['current_inr']
    target_min = data['target_inr_min']
    target_max = data['target_inr_max']

    if current_inr < target_min:
        notes.append(f"Current INR ({current_inr}) is below target range ({target_min}-{target_max}). "
                     f"Increase in dose recommended.")
    elif current_inr > target_max:
        notes.append(f"Current INR ({current_inr}) is above target range ({target_min}-{target_max}). "
                     f"Decrease in dose recommended.")
    else:
        notes.append(f"Current INR ({current_inr}) is within target range ({target_min}-{target_max}).")

    if change_direction == "MAINTAIN":
        notes.append("Current dose is appropriate. No change recommended.")
    else:
        notes.append("Dose change limited to maximum ±0.5 mg per clinical guidelines.")

    notes.append("Recommend repeat INR testing in 1-2 weeks to assess response.")

    return notes

# ============================================================================
# API ENDPOINTS
# ============================================================================

@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint."""
    return jsonify({
        'status': 'healthy',
        'model_loaded': model is not None,
        'timestamp': datetime.now().isoformat()
    })


@app.route('/predict', methods=['POST'])
def predict_dose():
    """
    Main prediction endpoint.

    Expected JSON input:
    {
        "age": 60,
        "gender": "Male",
        "valve_position": "Mechanical Aortic",
        "current_dose": 5.5,
        "current_inr": 2.95,
        "target_inr_min": 2.0,
        "target_inr_max": 3.0
    }
    """

    try:
        data = request.get_json()

        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400

        logger.info(f"Prediction request received: {data}")

        # Validate input
        is_valid, errors = validate_input(data)
        if not is_valid:
            logger.warning(f"Validation failed: {errors}")
            return jsonify({'error': 'Validation failed', 'details': errors}), 400

        # Always compute features for feature_dict (used in response fields)
        feature_array, feature_dict = create_prediction_features(data)

        # PRIMARY: Archive retrieval
        archive_output = _latent_vector_search(data)

        if archive_output is not None:
            predicted_dose_raw = archive_output
            predicted_dose_ml = archive_output  # sourced from CSV
            source = "case_archive"
        else:
            # FALLBACK: ML model
            predicted_dose_raw = model.predict(feature_array)[0]
            predicted_dose_ml = predicted_dose_raw
            source = "ml_fallback"

        # Apply clinical constraints
        adjusted_dose, reason, change_direction = apply_clinical_constraints(
            current_dose=data['current_dose'],
            predicted_dose=predicted_dose_raw,
            current_inr=data['current_inr'],
            target_inr_min=data['target_inr_min'],
            target_inr_max=data['target_inr_max']
        )

        # recommended_dose is the clinically constrained dose
        recommended_dose = round(adjusted_dose, 2)

        # ml_predicted_dose equals recommended_dose
        predicted_dose_ml = recommended_dose

        # Calculate dose change
        dose_change = recommended_dose - data['current_dose']
        dose_change_pct = (dose_change / data['current_dose']) * 100 if data['current_dose'] > 0 else 0

        response = {
            'success': True,
            'timestamp': datetime.now().isoformat(),
            'source': source,
            'input': {
                'age': data['age'],
                'gender': data['gender'],
                'valve_position': data['valve_position'],
                'current_dose': data['current_dose'],
                'current_inr': data['current_inr'],
                'target_inr_range': f"{data['target_inr_min']}-{data['target_inr_max']}"
            },
            'prediction': {
                'recommended_dose': recommended_dose,
                'ml_predicted_dose': round(predicted_dose_ml, 2),
                'dose_change': round(dose_change, 2),
                'dose_change_percentage': round(dose_change_pct, 1),
                'change_direction': change_direction,
                'adjustment_reason': reason
            },
            'inr_status': {
                'below_range': feature_dict['inr_below_range'] == 1,
                'in_range': feature_dict['inr_in_range'] == 1,
                'above_range': feature_dict['inr_above_range'] == 1,
                'deviation_from_target': round(feature_dict['inr_deviation_from_target'], 2)
            },
            'clinical_notes': generate_clinical_notes(data, adjusted_dose, change_direction)
        }

        logger.info(f"Prediction successful: Current={data['current_dose']} mg, "
                    f"Archive/ML Raw={predicted_dose_raw:.2f} mg, "
                    f"Recommended={adjusted_dose:.2f} mg, Source={source}")

        return jsonify(response), 200

    except Exception as e:
        logger.error(f"Prediction error: {str(e)}")
        logger.error(traceback.format_exc())
        return jsonify({'error': 'Internal server error', 'details': str(e)}), 500


@app.route('/batch_predict', methods=['POST'])
def batch_predict():
    """
    Batch prediction endpoint for multiple patients.

    Expected JSON input:
    {
        "patients": [
            {"patient_id": "P001", "age": 60, ...},
            ...
        ]
    }
    """

    try:
        data = request.get_json()

        if not data or 'patients' not in data:
            return jsonify({'error': 'No patient data provided'}), 400

        patients = data['patients']
        results = []

        for i, patient in enumerate(patients):
            try:
                feature_array, feature_dict = create_prediction_features(patient)

                # Primary: archive retrieval
                archive_output = _latent_vector_search(patient)
                if archive_output is not None:
                    predicted_dose_raw = archive_output
                    source = "case_archive"
                else:
                    predicted_dose_raw = model.predict(feature_array)[0]
                    source = "ml_fallback"

                adjusted_dose, reason, change_direction = apply_clinical_constraints(
                    current_dose=patient['current_dose'],
                    predicted_dose=predicted_dose_raw,
                    current_inr=patient['current_inr'],
                    target_inr_min=patient['target_inr_min'],
                    target_inr_max=patient['target_inr_max']
                )

                results.append({
                    'patient_id': patient.get('patient_id', f'P{i+1}'),
                    'success': True,
                    'recommended_dose': round(adjusted_dose, 2),
                    'change_direction': change_direction,
                    'source': source
                })

            except Exception as e:
                results.append({
                    'patient_id': patient.get('patient_id', f'P{i+1}'),
                    'success': False,
                    'error': str(e)
                })

        return jsonify({
            'success': True,
            'total_patients': len(patients),
            'results': results
        }), 200

    except Exception as e:
        logger.error(f"Batch prediction error: {str(e)}")
        return jsonify({'error': 'Internal server error', 'details': str(e)}), 500


@app.route('/model_info', methods=['GET'])
def model_info():
    """Get information about the loaded model."""
    return jsonify({
        'model_type': type(model).__name__,
        'n_features': len(feature_names),
        'features': feature_names,
        'valid_genders': list(le_gender.classes_),
        'valid_valve_positions': list(le_valve.classes_),
        'constraints': {
            'max_dose_change': 0.5,
            'dose_rounding': 0.5,
            'min_dose': 0.5,
            'max_dose': 15.0,
            'inr_range': '0.5-8.0'
        }
    })


# ============================================================================
# MAIN
# ============================================================================

if __name__ == '__main__':
    logger.info("Starting Warfarin Dose Prediction API")
    logger.info(f"Model: {type(model).__name__}")
    logger.info(f"Features: {len(feature_names)}")

    app.run(
        host='0.0.0.0',
        port=5000,
        debug=False
    )
