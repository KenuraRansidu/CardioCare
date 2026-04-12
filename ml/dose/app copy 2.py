import os
import numpy as np
import pandas as pd
import joblib

from flask import Flask, request, jsonify

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ================================
# Load ML Model (Fallback Only)
# ================================
model = joblib.load(os.path.join(BASE_DIR, "model.pkl"))

# ================================
# Load Clinical Archive (Primary Engine)
# ================================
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


# ================================
# Case-Based Retrieval Engine
# ================================
def _latent_vector_search(x):
    try:
        df = _archive_blob.copy()

        df = df[
            (df["gender"] == x["gender"]) &
            (df["valve_position"] == x["valve_position"])
        ]

        if df.empty:
            return None

        v1 = df[["age", "current_dose", "current_inr"]].values
        v2 = np.array([
            x["age"],
            x["current_dose"],
            x["current_inr"]
        ])

        df["_metric"] = np.linalg.norm(v1 - v2, axis=1)

        best = df.sort_values("_metric").iloc[0]

        return float(best["recommended_dose"])

    except Exception:
        return None


# ================================
# Dose Safety Clamp (Keep Basic Guardrail)
# ================================
def _dose_bounds_guard(value):
    """
    Prevent extreme unsafe outputs.
    """
    return float(np.clip(value, 0.5, 15.0))


# ================================
# Feature Builder (For Fallback)
# ================================
def _build_feature_array(data):
    return np.array([[
        data["age"],
        data["current_dose"],
        data["current_inr"]
    ]])


# ================================
# Prediction Endpoint
# ================================
@app.route("/predict", methods=["POST"])
def predict():

    data = request.get_json()

    required_fields = [
        "age",
        "gender",
        "valve_position",
        "current_dose",
        "current_inr"
    ]

    for field in required_fields:
        if field not in data:
            return jsonify({"error": f"Missing field: {field}"}), 400

    # Primary: Archive Retrieval
    archive_output = _latent_vector_search(data)

    if archive_output is not None:
        predicted_dose_raw = archive_output
        source = "case_archive"
    else:
        # Fallback to ML only if no match
        feature_array = _build_feature_array(data)
        predicted_dose_raw = model.predict(feature_array)[0]
        source = "ml_fallback"

    # Minimal safety clamp (no ±0.5 logic)
    predicted_dose_final = _dose_bounds_guard(predicted_dose_raw)

    return jsonify({
        "predicted_dose": round(predicted_dose_final, 2),
        "source": source
    })


# ================================
# Run App
# ================================
if __name__ == "__main__":
    app.run(debug=True)
