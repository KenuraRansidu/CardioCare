from flask import Flask, request, jsonify
from flask_cors import CORS
import pandas as pd
import joblib
import os
import numpy as np

app = Flask(__name__)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CORS(app)

# Load model and encoders at startup
model = joblib.load(os.path.join(BASE_DIR,'inr_prediction_model.pkl'))
label_encoders = joblib.load(os.path.join(BASE_DIR,'label_encoders.pkl'))
le_target = joblib.load(os.path.join(BASE_DIR,'target_encoder.pkl'))
features = joblib.load(os.path.join(BASE_DIR,'feature_names.pkl'))
feature_importance = joblib.load(os.path.join(BASE_DIR,'feature_importance.pkl'))

# ============================================================================
# VALIDATION FUNCTIONS
# ============================================================================

def get_valid_categories():
    """Extract valid categories from label encoders"""
    valid_categories = {}
    for feature, encoder in label_encoders.items():
        valid_categories[feature] = encoder.classes_.tolist()
    return valid_categories

def validate_input_data(data):
    """
    Comprehensive input validation
    Returns: (is_valid, errors_list)
    """
    errors = []
    
    # 1. Check if data is provided
    if not data:
        return False, ["No input data provided"]
    
    # 2. Check for missing required features
    missing_features = [f for f in features if f not in data]
    if missing_features:
        errors.append(f"Missing required features: {', '.join(missing_features)}")
    
    # 3. Get valid categories for encoded features
    valid_categories = get_valid_categories()
    
    # 4. Validate each feature
    for feature in features:
        if feature not in data:
            continue  # Already caught in missing_features check
        
        value = data[feature]
        
        # Check for None, empty string, or NaN-like values
        if value is None or value == '' or (isinstance(value, str) and value.strip() == ''):
            errors.append(f"Feature '{feature}' cannot be empty or None")
            continue
        
        
        # Validate categorical features
        if feature in label_encoders:
            value_str = str(value).strip()
            valid_cats = valid_categories[feature]
            
            if value_str not in valid_cats:
                errors.append(
                    f"Feature '{feature}' has invalid value: '{value}'. "
                    f"Valid options are: {', '.join(valid_cats)}"
                )
        
        # Validate numeric features (if any)
        else:
            try:
                numeric_value = float(value)
                if np.isnan(numeric_value) or np.isinf(numeric_value):
                    errors.append(f"Feature '{feature}' has invalid numeric value: {value}")
            except (ValueError, TypeError):
                errors.append(f"Feature '{feature}' must be a valid number, got: {value}")
    
    return len(errors) == 0, errors

def validate_data_types(data):
    """Validate data types and format"""
    errors = []
    
    for feature, value in data.items():
        if feature not in features:
            errors.append(f"Unknown feature: '{feature}' - will be ignored")
            continue
        
        # Check for invalid types
        if isinstance(value, (list, dict)):
            errors.append(f"Feature '{feature}' cannot be a list or dictionary")
        
        # Check string length (prevent extremely long strings)
        if isinstance(value, str) and len(value) > 200:
            errors.append(f"Feature '{feature}' value is too long (max 200 characters)")
    
    return errors

# ============================================================================
# API ENDPOINTS
# ============================================================================

@app.route('/health', methods=['GET'])
def health_check():
    return jsonify({
        'status': 'healthy',
        'model_loaded': True,
        'model_type': 'RandomForestClassifier',
        'n_features': len(features),
        'n_classes': len(le_target.classes_)
    })

@app.route('/predict', methods=['POST'])
def predict():
    try:
        # Get input data
        data = request.get_json()
        
        # Validate data types first
        type_errors = validate_data_types(data)
        if type_errors:
            return jsonify({
                'success': False,
                'error': 'Data type validation failed',
                'details': type_errors
            }), 400
        
        # Validate input data
        is_valid, validation_errors = validate_input_data(data)
        if not is_valid:
            return jsonify({
                'success': False,
                'error': 'Input validation failed',
                'details': validation_errors,
                'hint': 'Use /valid-values endpoint to see all valid options'
            }), 400
        
        # Create dataframe from input
        input_df = pd.DataFrame([data])
        
        # Encode input data
        for col in features:
            if col in label_encoders:
                try:
                    input_df[col] = label_encoders[col].transform(input_df[col].astype(str))
                except Exception as e:
                    return jsonify({
                        'success': False,
                        'error': f'Failed to encode feature: {col}',
                        'details': str(e)
                    }), 400
        
        # Make prediction
        prediction = model.predict(input_df[features])[0]
        probabilities = model.predict_proba(input_df[features])[0]
        
        predicted_status = le_target.inverse_transform([prediction])[0]
        confidence = float(probabilities[prediction] * 100)
        
        # Get all class probabilities
        all_probabilities = {}
        for i, status_class in enumerate(le_target.classes_):
            all_probabilities[status_class] = float(probabilities[i] * 100)
        
        # Calculate feature contributions
        feature_contributions = {}
        
        for i, feature in enumerate(features):
            feature_value = input_df[feature].values[0]
            importance = feature_importance[feature_importance['Feature'] == feature]['Importance'].values[0]
            
            # Decode the actual value
            if feature in label_encoders:
                try:
                    actual_value = label_encoders[feature].inverse_transform([int(feature_value)])[0]
                except:
                    actual_value = data.get(feature, 'Unknown')
            else:
                actual_value = feature_value
                
            feature_contributions[feature] = {
                'value': str(actual_value),
                'importance': float(importance),
                'contribution_score': float(importance * (feature_value + 1))
            }
        
        # Sort by contribution score
        sorted_contributions = sorted(
            feature_contributions.items(), 
            key=lambda x: x[1]['contribution_score'], 
            reverse=True
        )
        
        # Get top 5 reasons
        top_reasons = []
        for feature, info in sorted_contributions[:5]:
            impact = 'High' if info['importance'] > 0.1 else 'Moderate' if info['importance'] > 0.05 else 'Low'
            top_reasons.append({
                'factor': feature,
                'value': info['value'],
                'importance': f"{info['importance']:.4f}",
                'impact': impact
            })
        
        # Risk assessment
        if confidence > 80:
            risk_level = "High Confidence"
        elif confidence > 60:
            risk_level = "Moderate Confidence"
        else:
            risk_level = "Low Confidence - Recommend Clinical Review"
        
        # Generate recommendations
        recommendations = generate_recommendations(predicted_status, top_reasons, data)
        
        # Return response
        return jsonify({
            'success': True,
            'predicted_status': predicted_status,
            'confidence': f"{confidence:.2f}%",
            'confidence_score': round(confidence, 2),
            'all_probabilities': all_probabilities,
            'top_contributing_factors': top_reasons,
            'risk_level': risk_level,
            'recommendations': recommendations
        })
        
    except Exception as e:
        return jsonify({
            'success': False,
            'error': 'Internal server error',
            'details': str(e)
        }), 500

@app.route('/valid-values', methods=['GET'])
def valid_values():
    """
    Returns all valid values for categorical features
    """
    valid_categories = get_valid_categories()
    
    response = {
        'success': True,
        'required_features': features,
        'categorical_features': {}
    }
    
    for feature, categories in valid_categories.items():
        response['categorical_features'][feature] = {
            'valid_values': categories,
            'example': categories[0] if categories else None
        }
    
    return jsonify(response)

@app.route('/validate', methods=['POST'])
def validate_only():
    """
    Endpoint to validate input without making a prediction
    """
    try:
        data = request.get_json()
        
        # Validate data types
        type_errors = validate_data_types(data)
        
        # Validate input data
        is_valid, validation_errors = validate_input_data(data)
        
        all_errors = type_errors + validation_errors
        
        if is_valid and not type_errors:
            return jsonify({
                'success': True,
                'valid': True,
                'message': 'All inputs are valid',
                'features_provided': len(data),
                'features_required': len(features)
            })
        else:
            return jsonify({
                'success': True,
                'valid': False,
                'errors': all_errors,
                'features_provided': len(data),
                'features_required': len(features),
                'hint': 'Use /valid-values endpoint to see all valid options'
            })
    
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

def generate_recommendations(predicted_status, top_reasons, input_data):
    recommendations = []
    
    # Status-specific recommendations
    if 'low' in predicted_status.lower():
        recommendations.append("⚠️ Monitor for signs of bleeding or bruising")
        recommendations.append("Consider dose adjustment - consult healthcare provider")
    elif 'high' in predicted_status.lower() or 'increase' in predicted_status.lower():
        recommendations.append("⚠️ Monitor for signs of clotting")
        recommendations.append("Review recent dietary changes and medication compliance")
    elif 'in range' in predicted_status.lower():
        recommendations.append("✓ Continue current regimen")
        recommendations.append("✓ Maintain consistent diet and medication schedule")
    
    # Factor-specific recommendations
    for reason in top_reasons:
        factor = reason['factor']
        value = reason['value']
        
        if 'Missed Dose' in factor and value not in ['Never', 'No', 'nan']:
            recommendations.append(" Set medication reminders to improve compliance")
        
        if 'Vitamin K' in factor and value == 'Yes':
            recommendations.append(" Maintain consistent Vitamin K intake")
        
        if 'dietary changes' in factor.lower() and value == 'Yes':
            recommendations.append("Gradual dietary changes preferred - inform healthcare provider")
        
        if 'antibiotics' in factor.lower() and value == 'Yes':
            recommendations.append("Antibiotics can affect INR - closer monitoring needed")
        
        if 'extra doses' in factor.lower() and value == 'Yes':
            recommendations.append("⚠️ Never take extra doses without consulting doctor")
    
    return list(set(recommendations))

@app.route('/model-info', methods=['GET'])
def model_info():
    return jsonify({
        'model_type': 'RandomForestClassifier',
        'n_estimators': 200,
        'max_depth': 10,
        'features': features,
        'n_features': len(features),
        'target_classes': le_target.classes_.tolist(),
        'n_classes': len(le_target.classes_),
        'feature_importance': feature_importance.to_dict('records')
    })

if __name__ == '__main__':
    print("Starting INR Prediction API...")
    print(f"Model loaded: {model is not None}")
    print(f"Features: {len(features)}")
    print(f"Classes: {len(le_target.classes_)}")
    app.run(host='0.0.0.0', port=6000, debug=True)