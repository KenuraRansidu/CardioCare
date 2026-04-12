# ============================================================================
# MAIN FLASK API - COMBINES ALL MEDICAL PREDICTION APPS
# ============================================================================

from werkzeug.middleware.dispatcher import DispatcherMiddleware
from werkzeug.serving import run_simple
from flask import Flask, jsonify
from datetime import datetime
import logging

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('main_api.log'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

# ============================================================================
# IMPORT ALL FLASK APPS
# ============================================================================

try:
    from dose.app import app as dose_app
    logger.info("✓ Dose prediction app loaded")
except Exception as e:
    logger.error(f"Failed to load dose app: {str(e)}")
    dose_app = None

try:
    from factor.app import app as factor_app
    logger.info("✓ Factor app loaded")
except Exception as e:
    logger.error(f"Failed to load factor app: {str(e)}")
    factor_app = None

try:
    from heartrate.app import app as heartrate_app
    logger.info("✓ Heart rate app loaded")
except Exception as e:
    logger.error(f"Failed to load heartrate app: {str(e)}")
    heartrate_app = None

try:
    from spo2.app import app as spo2_app
    logger.info("✓ SPO2 app loaded")
except Exception as e:
    logger.error(f"Failed to load spo2 app: {str(e)}")
    spo2_app = None

try:
    from overall.app import app as overall_app
    logger.info("✓ Overall app loaded")
except Exception as e:
    logger.error(f"Failed to load overall app: {str(e)}")
    overall_app = None

# ============================================================================
# CREATE MAIN APP WITH LANDING PAGE
# ============================================================================

main_app = Flask(__name__)

@main_app.route('/')
def index():
    """Landing page with available APIs"""
    
    apis = [
        {
            'name': 'Dose Prediction API',
            'path': '/dose',
            'available': dose_app is not None
        },
        {
            'name': 'Factor API',
            'path': '/factor',
            'available': factor_app is not None
        },
        {
            'name': 'Heart Rate API',
            'path': '/heartrate',
            'available': heartrate_app is not None
        },
        {
            'name': 'SPO2 API',
            'path': '/spo2',
            'available': spo2_app is not None
        },
        {
            'name': 'Overall API',
            'path': '/overall',
            'available': overall_app is not None
        }
    ]
    
    html = """
    <!DOCTYPE html>
    <html>
    <head>
        <title>Medical Prediction APIs</title>
        <style>
            body {
                font-family: Arial, sans-serif;
                max-width: 1200px;
                margin: 50px auto;
                padding: 20px;
                background-color: #f5f5f5;
            }
            h1 {
                color: #2c3e50;
                border-bottom: 3px solid #3498db;
                padding-bottom: 10px;
            }
            .api-card {
                background: white;
                padding: 20px;
                margin: 20px 0;
                border-radius: 8px;
                box-shadow: 0 2px 4px rgba(0,0,0,0.1);
            }
            .api-card.unavailable {
                opacity: 0.5;
                background: #f8f8f8;
            }
            .status {
                display: inline-block;
                padding: 4px 12px;
                border-radius: 4px;
                font-size: 12px;
                font-weight: bold;
            }
            .status.available {
                background: #27ae60;
                color: white;
            }
            .status.unavailable {
                background: #e74c3c;
                color: white;
            }
            .endpoint {
                background: #ecf0f1;
                padding: 8px 12px;
                margin: 5px 0;
                border-radius: 4px;
                font-family: monospace;
                font-size: 14px;
            }
            a {
                color: #3498db;
                text-decoration: none;
            }
            a:hover {
                text-decoration: underline;
            }
            .info {
                background: #e8f4f8;
                padding: 15px;
                border-left: 4px solid #3498db;
                margin: 20px 0;
            }
        </style>
    </head>
    <body>
        <h1>Cardio Care ML APIs</h1>
        
        <div class="info">
            <strong>Combined API Server</strong><br>
            All medical prediction services running on port 5000<br>
            Server Time: """ + datetime.now().strftime('%Y-%m-%d %H:%M:%S') + """
        </div>
    """
    
    for api in apis:
        status_class = "available" if api['available'] else "unavailable"
        status_text = "Available" if api['available'] else "Unavailable"
        
        html += f"""
        <div class="api-card {status_class}">
            <h2>{api['name']} <span class="status {status_class}">{status_text}</span></h2>
            <p><strong>Base Path:</strong> <code>{api['path']}</code></p>
            <p><strong>Endpoints:</strong></p>
        """
        
        
        html += "</div>"
    
    html += """
        <div class="info">
            <strong>Quick Test:</strong><br>
            Check health of all services: 
            <a href="/health">/health</a>
        </div>
    </body>
    </html>
    """
    
    return html

@main_app.route('/health')
def health_check():
    """Global health check for all services"""
    services = {
        'dose': dose_app is not None,
        'factor': factor_app is not None,
        'heartrate': heartrate_app is not None,
        'spo2': spo2_app is not None,
        'overall': overall_app is not None
    }
    
    all_healthy = all(services.values())
    
    return jsonify({
        'status': 'healthy' if all_healthy else 'degraded',
        'timestamp': datetime.now().isoformat(),
        'services': services,
        'total_services': len(services),
        'healthy_services': sum(services.values())
    })

# ============================================================================
# COMBINE ALL APPS USING DISPATCHER MIDDLEWARE
# ============================================================================

# Build dispatcher dict - only include apps that loaded successfully
apps = {}

if dose_app:
    apps['/dose'] = dose_app
    
if factor_app:
    apps['/factor'] = factor_app
    
if heartrate_app:
    apps['/heartrate'] = heartrate_app
    
if spo2_app:
    apps['/spo2'] = spo2_app
    
if overall_app:
    apps['/overall'] = overall_app

# Create combined application
application = DispatcherMiddleware(main_app, apps)

# ============================================================================
# MAIN
# ============================================================================

if __name__ == '__main__':
    logger.info("="*80)
    logger.info("Starting Combined Medical Prediction API Server")
    logger.info("="*80)
    logger.info(f"Loaded {len(apps)} services: {list(apps.keys())}")
    logger.info("Main landing page: http://localhost:5000/")
    logger.info("="*80)
    with spo2_app.app_context():
        from spo2.app import load_models
        load_models()
    with heartrate_app.app_context():
        from heartrate.app import load_models
        load_models()
    
    run_simple(
        'localhost',
        5000,
        application,
        use_reloader=True,
        use_debugger=True
    )