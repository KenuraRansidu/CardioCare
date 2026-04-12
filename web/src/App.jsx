import React, { useState, useEffect, useCallback } from 'react';
import { Users, UserPlus, FileText, Activity, LogOut, Menu, X, Stethoscope, Calendar, Plus, AlertCircle } from 'lucide-react';

// ==================== API CONFIGURATION ====================
const API_CONFIG = {
  isOnline: true,
  baseUrl: 'http://65.2.83.110:8080',
  endpoints: {
    login: true,
    fetchDoctors: true,
    createDoctor: true,
    fetchPatients: true,
    createPatient: true,
    fetchRecords: true,
    addRecord: true,
  }
};

const MOCK_DATA = {
  users: [
    { email: 'admin@hospital.com', password: 'admin123', role: 'ADMIN', name: 'Admin User', userId: '1' },
    { email: 'doctor@hospital.com', password: 'doctor123', role: 'DOCTOR', name: 'Dr. Sarah Johnson', userId: '2', doctorProfileId: '1' }
  ],
  doctors: [
    { id: '1', fullName: 'Dr. Sarah Johnson', specialty: 'Cardiology', phoneNumber: '+1 555-0101', clinicAddress: '123 Medical Plaza', email: 'doctor@hospital.com' },
    { id: '2', fullName: 'Dr. Michael Chen', specialty: 'Pediatrics', phoneNumber: '+1 555-0102', clinicAddress: '456 Health Center' }
  ],
  patients: [
    { id: '1', fullName: 'John Smith', gender: 'Male', phoneNumber: '+1 555-0201', address: '789 Oak Street', email: 'john@email.com' },
    { id: '2', fullName: 'Emma Wilson', gender: 'Female', phoneNumber: '+1 555-0202', address: '321 Pine Avenue', email: 'emma@email.com' }
  ],
  records: [
    { id: '1', patientId: '1', inr: 2.5, dose: 5.00, notes: 'Monitor blood pressure weekly', recordDate: '2024-12-01', patient: { fullName: 'John Smith' } },
    { id: '2', patientId: '2', inr: 3.2, dose: 4.00, notes: 'Follow-up in 3 months', recordDate: '2024-12-10', patient: { fullName: 'Emma Wilson' } }
  ]
};

// ==================== VALIDATION HELPERS ====================
const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validateSriLankaPhone = (phone) => /^(?:\+94|94|0)7[0-9]{8}$/.test(phone.replace(/[\s-]/g, ''));

// ==================== TIME PICKER COMPONENT ====================
const TimePicker = ({ value, onChange, required }) => {
  // Parse incoming HH:MM or HH:MM:SS → local 12h state
  const parseTime = (val) => {
    if (!val) return { hour: '06', minute: '00', period: 'PM' };
    const [h, m] = val.split(':');
    const hourNum = parseInt(h, 10);
    return {
      hour: hourNum === 0 ? '12' : hourNum > 12 ? String(hourNum - 12).padStart(2, '0') : String(hourNum).padStart(2, '0'),
      minute: ['00', '30'].includes(m) ? m : '00',
      period: hourNum >= 12 ? 'PM' : 'AM',
    };
  };

  const parsed = parseTime(value);
  const [localHour, setLocalHour] = useState(parsed.hour);
  const [localMinute, setLocalMinute] = useState(parsed.minute);
  const [localPeriod, setLocalPeriod] = useState(parsed.period);

  // Always output HH:MM:SS (seconds always 00)
  const toValue = (h, m, p) => {
    let hourNum = parseInt(h, 10);
    if (p === 'AM' && hourNum === 12) hourNum = 0;
    if (p === 'PM' && hourNum !== 12) hourNum += 12;
    return `${String(hourNum).padStart(2, '0')}:${m}:00`;
  };

  // Fire default on mount so parent has a value immediately
  useEffect(() => {
    onChange(toValue(localHour, localMinute, localPeriod));
  }, []);

  const handleHour = (e) => { setLocalHour(e.target.value); onChange(toValue(e.target.value, localMinute, localPeriod)); };
  const handleMinute = (e) => { setLocalMinute(e.target.value); onChange(toValue(localHour, e.target.value, localPeriod)); };
  const handlePeriod = (e) => { setLocalPeriod(e.target.value); onChange(toValue(localHour, localMinute, e.target.value)); };

  const hours = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const minutes = ['00', '30'];

  const selectCls = 'h-12 px-3 py-1 text-base border-2 border-gray-200 focus:border-blue-500 rounded-lg outline-none transition-colors bg-white cursor-pointer';

  return (
    <div className="flex gap-2 items-center">
      <select value={localHour} onChange={handleHour} className={selectCls}>
        {hours.map(h => <option key={h} value={h}>{h}</option>)}
      </select>
      <span className="font-bold text-gray-400 text-lg">:</span>
      <select value={localMinute} onChange={handleMinute} className={selectCls}>
        {minutes.map(m => <option key={m} value={m}>{m}</option>)}
      </select>
      <select value={localPeriod} onChange={handlePeriod} className={selectCls}>
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
};

// ==================== ALERT COMPONENT ====================
const Alert = ({ type, message, onClose }) => (
  <div className={`fixed top-4 right-4 z-50 max-w-md p-4 rounded-lg shadow-lg ${type === 'error' ? 'bg-red-50 border-2 border-red-200' : 'bg-green-50 border-2 border-green-200'}`}>
    <div className="flex items-center gap-3">
      <AlertCircle className={type === 'error' ? 'text-red-600' : 'text-green-600'} size={20} />
      <p className={`flex-1 ${type === 'error' ? 'text-red-800' : 'text-green-800'}`}>{message}</p>
      <button onClick={onClose} className="text-gray-500 hover:text-gray-700"><X size={20} /></button>
    </div>
  </div>
);

// ==================== CREATE DOCTOR FORM ====================
// Defined OUTSIDE AdminPortal to prevent remounting on every render
const CreateDoctorForm = ({ onSubmit, loading, onCancel, errors, setErrors }) => {
  const [form, setForm] = useState({
    fullName: '', email: '', password: '', specialty: '', phone: '', clinicAddress: ''
  });

  const set = (field) => (e) => {
    const val = e.target.value;
    setForm(prev => ({ ...prev, [field]: val }));
    if (field === 'email') {
      setErrors(prev => ({ ...prev, email: validateEmail(val) ? '' : 'Please enter a valid email address.' }));
    }
    if (field === 'phone') {
      setErrors(prev => ({ ...prev, phone: validateSriLankaPhone(val) ? '' : 'Enter a valid Sri Lanka phone number (e.g. 077 123 4567).' }));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const emailErr = validateEmail(form.email) ? '' : 'Please enter a valid email address.';
    const phoneErr = validateSriLankaPhone(form.phone) ? '' : 'Enter a valid Sri Lanka phone number (e.g. 077 123 4567).';
    setErrors({ email: emailErr, phone: phoneErr });
    if (emailErr || phoneErr) return;
    onSubmit(form);
  };

  const inputCls = 'w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none';

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-gray-800 mb-6">Add New Doctor</h1>
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-lg p-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Full Name *</label>
            <input type="text" placeholder="Dr. John Smith" value={form.fullName} onChange={set('fullName')} className={inputCls} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Email *</label>
            <input
              type="text"
              placeholder="doctor@hospital.com"
              value={form.email}
              onChange={set('email')}
              className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none ${errors.email ? 'border-red-400' : 'border-gray-300'}`}
              required
            />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Password *</label>
            <input type="password" placeholder="Secure password" value={form.password} onChange={set('password')} className={inputCls} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Specialty *</label>
            <input type="text" placeholder="e.g., Cardiology" value={form.specialty} onChange={set('specialty')} className={inputCls} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Phone *</label>
            <input
              type="tel"
              placeholder="077 123 4567"
              value={form.phone}
              onChange={set('phone')}
              className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none ${errors.phone ? 'border-red-400' : 'border-gray-300'}`}
              required
            />
            {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Clinic Address *</label>
            <input type="text" placeholder="123 Medical St, City" value={form.clinicAddress} onChange={set('clinicAddress')} className={inputCls} required />
          </div>
        </div>
        <div className="flex gap-4">
          <button type="submit" disabled={loading}
            className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 text-white py-3 rounded-lg font-semibold hover:shadow-lg transition-all disabled:opacity-50">
            {loading ? 'Creating...' : 'Create Doctor'}
          </button>
          <button type="button" onClick={onCancel}
            className="px-6 py-3 border-2 border-gray-300 rounded-lg font-semibold hover:bg-gray-50 transition-all">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};

// INR ranges for Mechanical valves only
const INR_RANGES = {
  Aortic: { min: '2.0', max: '3.0' },
  Mitral: { min: '2.5', max: '3.5' },
};

// ==================== CREATE PATIENT FORM ====================
const CreatePatientForm = ({ onSubmit, loading, onCancel }) => {
  const [form, setForm] = useState({
    fullName: '', age: '', weight: '', gender: '',
    valveType: 'Mechanical', valvePosition: '', inrMin: '', inrMax: '',
    warfarine: '', warfarineTime: '18:00:00',
    email: '', password: '',
  });

  const set = (field) => (e) => setForm(prev => ({ ...prev, [field]: e.target.value }));

  // When valve position changes, auto-set INR min/max
  const handlePositionChange = (e) => {
    const pos = e.target.value;
    const range = INR_RANGES[pos] || { min: '', max: '' };
    setForm(prev => ({ ...prev, valvePosition: pos, inrMin: range.min, inrMax: range.max }));
  };

  const handleTimeChange = (val) => setForm(prev => ({ ...prev, warfarineTime: val }));

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  const inputCls = 'h-12 w-full px-3 py-1 text-base border-2 border-gray-200 focus:border-blue-500 rounded-lg outline-none transition-colors bg-white';
  const labelCls = 'flex items-center gap-2 text-sm font-medium text-gray-700';
  const readonlyCls = 'h-12 w-full px-3 py-1 text-base border-2 border-blue-100 bg-blue-50 text-blue-700 font-semibold rounded-lg outline-none';

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-gray-800 mb-6">Add New Patient</h1>
      <form onSubmit={handleSubmit} className="space-y-5">

        {/* Personal Information */}
        <div className="bg-white rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="text-blue-900 font-semibold text-lg pb-2 border-b border-blue-100">Personal Information</h3>
          <div className="space-y-2">
            <label className={labelCls}>Full Name *</label>
            <input className={inputCls} placeholder="Enter full name" value={form.fullName} onChange={set('fullName')} required />
          </div>
          <div className="space-y-2">
            <label className={labelCls}>Email *</label>
            <input type="email" className={inputCls} placeholder="patient@email.com" value={form.email} onChange={set('email')} required />
          </div>
          <div className="space-y-2">
            <label className={labelCls}>Password *</label>
            <input type="password" className={inputCls} placeholder="Secure password" value={form.password} onChange={set('password')} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className={labelCls}>Age *</label>
              <input type="number" className={inputCls} placeholder="Age" min="0" value={form.age} onChange={set('age')} required />
            </div>
            <div className="space-y-2">
              <label className={labelCls}>Weight (kg) *</label>
              <input type="number" step="0.1" className={inputCls} placeholder="Weight" min="0" value={form.weight} onChange={set('weight')} required />
            </div>
          </div>
          <div className="space-y-2">
            <label className={labelCls}>Gender *</label>
            <select className={inputCls} value={form.gender} onChange={set('gender')} required>
              <option value="">Select gender</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>

        {/* Medical Information */}
        <div className="bg-white rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="text-blue-900 font-semibold text-lg pb-2 border-b border-blue-100">Medical Information</h3>

          {/* Valve Type — fixed to Mechanical only */}
          <div className="space-y-2">
            <label className={labelCls}>Valve Type</label>
            <div className={readonlyCls + ' flex items-center'}>
              <span>Mechanical</span>
              <span className="ml-2 text-xs bg-blue-200 text-blue-800 px-2 py-0.5 rounded-full">Only supported</span>
            </div>
          </div>

          <div className="space-y-2">
            <label className={labelCls}>Valve Position *</label>
            <select className={inputCls} value={form.valvePosition} onChange={handlePositionChange} required>
              <option value="">Select valve position</option>
              <option value="Aortic">Aortic</option>
              <option value="Mitral">Mitral</option>
            </select>
            {form.valvePosition && (
              <p className="text-xs text-blue-600 font-medium">
                INR range auto-set for Mechanical {form.valvePosition} valve
              </p>
            )}
          </div>
        </div>

        {/* Warfarin Information */}
        <div className="bg-white rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="text-blue-900 font-semibold text-lg pb-2 border-b border-blue-100">Warfarin Information</h3>

          <div className="space-y-2">
            <label className={labelCls}>Target INR Range *</label>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <span className="text-xs text-gray-500">Min</span>
                <input
                  type="number" step="0.1"
                  className={form.valvePosition ? readonlyCls : inputCls}
                  placeholder="Min (e.g., 2.0)"
                  value={form.inrMin}
                  onChange={set('inrMin')}
                  readOnly={!!form.valvePosition}
                  required
                />
              </div>
              <div className="space-y-1">
                <span className="text-xs text-gray-500">Max</span>
                <input
                  type="number" step="0.1"
                  className={form.valvePosition ? readonlyCls : inputCls}
                  placeholder="Max (e.g., 3.0)"
                  value={form.inrMax}
                  onChange={set('inrMax')}
                  readOnly={!!form.valvePosition}
                  required
                />
              </div>
            </div>
            {!form.valvePosition && (
              <p className="text-xs text-gray-400">Select a valve position above to auto-fill INR range</p>
            )}
          </div>

          <div className="space-y-2">
            <label className={labelCls}>Prescribed Warfarin Dose (mg) *</label>
            <input type="number" step="0.5" className={inputCls} placeholder="e.g., 5.0" value={form.warfarine} onChange={set('warfarine')} required />
          </div>

          <div className="space-y-2">
            <label className={labelCls}>Warfarin Dose Time *</label>
            <TimePicker
              value={form.warfarineTime}
              onChange={handleTimeChange}
              required
            />
          </div>
        </div>

        <div className="flex gap-4">
          <button type="submit" disabled={loading}
            className="flex-1 h-14 bg-blue-500 hover:bg-blue-600 text-white rounded-xl shadow-md font-semibold text-sm transition-colors disabled:opacity-50">
            {loading ? 'Creating...' : 'Create Patient'}
          </button>
          <button type="button" onClick={onCancel}
            className="px-6 h-14 border-2 border-gray-300 rounded-xl font-semibold text-sm hover:bg-gray-50 transition-colors">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};

// ==================== ADD RECORD FORM ====================
const AddRecordForm = ({ selectedPatient, onSubmit, loading, onCancel }) => {
  const [form, setForm] = useState({ inr: '', dose: '', notes: '' });
  const set = (field) => (e) => setForm(prev => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  const inputCls = 'w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none';

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-gray-800 mb-6">Add Medical Record for {selectedPatient?.fullName}</h1>
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-lg p-8 space-y-6">
        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Current INR</label>
            <input type="number" placeholder="2.5" step="0.01" min="0" value={form.inr} onChange={set('inr')} className={inputCls} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Current DOSE</label>
            <input type="number" step="0.01" min="0" placeholder="0.00 mg" value={form.dose} onChange={set('dose')} className={inputCls} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
            <textarea rows="4" placeholder="Additional observations, follow-up instructions, etc." value={form.notes} onChange={set('notes')} className={inputCls} />
          </div>
        </div>
        <div className="flex gap-4">
          <button type="submit" disabled={loading}
            className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 text-white py-3 rounded-lg font-semibold hover:shadow-lg transition-all disabled:opacity-50">
            {loading ? 'Adding Record...' : 'Add Record'}
          </button>
          <button type="button" onClick={onCancel}
            className="px-6 py-3 border-2 border-gray-300 rounded-lg font-semibold hover:bg-gray-50 transition-all">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};

// ==================== MAIN COMPONENT ====================
const AdminPortal = () => {
  const [currentUser, setCurrentUser] = useState(null);
  const [credentials, setCredentials] = useState(null);
  const [currentView, setCurrentView] = useState('login');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [doctors, setDoctors] = useState([]);
  const [patients, setPatients] = useState([]);
  const [records, setRecords] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [loginErrors, setLoginErrors] = useState({ email: '' });
  const [doctorErrors, setDoctorErrors] = useState({ email: '', phone: '' });
  const [summaryData, setSummaryData] = useState([]);
  const [recoveryData, setRecoveryData] = useState([]);
  const [reportData, setReportData] = useState({ inr: [], trackerHistory: [], actionHistory: null });

  useEffect(() => {
    if (error || success) {
      const timer = setTimeout(() => { setError(null); setSuccess(null); }, 5000);
      return () => clearTimeout(timer);
    }
  }, [error, success]);

  useEffect(() => {
    if (currentUser?.role === 'ADMIN') fetchDoctors();
  }, [currentUser]);

  useEffect(() => {
    if (currentView === 'patients' && currentUser?.role === 'DOCTOR') {
      const doctorId = localStorage.getItem('userId');
      if (doctorId) fetchPatients(doctorId);
    }
  }, [currentView]);



  const isEndpointEnabled = (endpoint) => API_CONFIG.isOnline && API_CONFIG.endpoints[endpoint];

  const getAuthHeaders = useCallback(() => {
    if (!credentials) return {};
    const basicAuth = btoa(`${credentials.email}:${credentials.password}`);
    return { 'Authorization': `Basic ${basicAuth}`, 'Content-Type': 'application/json' };
  }, [credentials]);

  // ========== LOGIN ==========
  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);
    const email = e.target.email.value;
    const password = e.target.password.value;
    const emailErr = validateEmail(email) ? '' : 'Please enter a valid email address.';
    setLoginErrors({ email: emailErr });
    if (emailErr) return;
    setLoading(true);

    if (!isEndpointEnabled('login')) {
      setTimeout(() => {
        const mockUser = MOCK_DATA.users.find(u => u.email === email && u.password === password);
        if (mockUser) {
          setCredentials({ email, password });
          localStorage.setItem('userId', mockUser.userId);
          setCurrentUser({ email: mockUser.email, role: mockUser.role, name: mockUser.name, doctorProfileId: mockUser.doctorProfileId });
          setCurrentView('dashboard');
          setSuccess('Login successful! (OFFLINE MODE)');
        } else {
          setError('Invalid credentials (OFFLINE MODE)');
        }
        setLoading(false);
      }, 500);
      return;
    }

    try {
      const response = await fetch(`${API_CONFIG.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json();
      if (response.ok && result.msg === 'Login successful') {
        const creds = { email, password };
        setCredentials(creds);
        localStorage.setItem('userId', result.userId);
        let role = result.role;
        if (role.includes('ADMIN')) role = 'ADMIN';
        else if (role.includes('PATIENT')) role = 'PATIENT';
        else role = 'DOCTOR';
        if (role === 'DOCTOR') {
          const basicAuth = btoa(`${email}:${password}`);
          const doctorsRes = await fetch(`${API_CONFIG.baseUrl}/admin/doctors`, { headers: { Authorization: `Basic ${basicAuth}` } });
          const allDoctors = await doctorsRes.json();
          const doctorProfile = allDoctors.find(d => d.user?.email === email || d.email === email);
          setCurrentUser({ email, role, name: doctorProfile?.fullName || 'Doctor', doctorProfileId: doctorProfile?.id });
          // Fetch patients immediately so dashboard shows correct count on first render
          await fetchPatients(result.userId);
        } else {
          setCurrentUser({ email, role, name: 'Admin User' });
        }
        setCurrentView('dashboard');
        setSuccess('Login successful!');
      } else {
        setError(result.msg || 'Login failed');
      }
    } catch (err) {
      setError('Connection failed. Make sure backend is running on port 8080');
    } finally {
      setLoading(false);
    }
  };

  const fetchDoctors = async () => {
    if (!isEndpointEnabled('fetchDoctors')) {
      setTimeout(() => { setDoctors(MOCK_DATA.doctors); setLoading(false); }, 300);
      return;
    }
    try {
      setLoading(true);
      const response = await fetch(`${API_CONFIG.baseUrl}/admin/doctors`, { headers: getAuthHeaders() });
      if (response.ok) setDoctors(await response.json());
      else setError('Failed to fetch doctors');
    } catch { setError('Failed to connect to backend'); }
    finally { setLoading(false); }
  };

  const handleCreateDoctor = async (formData) => {
    setError(null);
    setLoading(true);

    if (!isEndpointEnabled('createDoctor')) {
      setTimeout(() => {
        const newDoctor = { id: String(MOCK_DATA.doctors.length + 1), fullName: formData.fullName, specialty: formData.specialty, phoneNumber: formData.phone, clinicAddress: formData.clinicAddress, email: formData.email };
        MOCK_DATA.doctors.push(newDoctor);
        setDoctors([...MOCK_DATA.doctors]);
        setSuccess('Doctor created successfully! (OFFLINE MODE)');
        setCurrentView('doctors');
        setLoading(false);
      }, 500);
      return;
    }

    const params = new URLSearchParams({ email: formData.email, password: formData.password, fullName: formData.fullName, specialty: formData.specialty, phone: formData.phone, clinicAddress: formData.clinicAddress });
    try {
      const response = await fetch(`${API_CONFIG.baseUrl}/admin/create-doctor?${params}`, { method: 'POST', headers: getAuthHeaders() });
      if (response.ok) {
        setSuccess(await response.text());
        await fetchDoctors();
        setCurrentView('doctors');
      } else {
        setError(await response.text());
      }
    } catch { setError('Failed to create doctor'); }
    finally { setLoading(false); }
  };

  const fetchPatients = async (doctorId) => {
    if (!isEndpointEnabled('fetchPatients')) {
      setTimeout(() => { setPatients(MOCK_DATA.patients); setLoading(false); }, 300);
      return;
    }
    try {
      setLoading(true);
      const response = await fetch(`http://65.2.83.110:8080/doctor/patients/${doctorId}`, { headers: getAuthHeaders() });
      if (response.ok) setPatients(await response.json());
      else setError('Failed to fetch patients');
    } catch { setError('Failed to connect to backend'); }
    finally { setLoading(false); }
  };

  const handleCreatePatient = async (data) => {
    setError(null);
    setLoading(true);

    if (!isEndpointEnabled('createPatient')) {
      setTimeout(() => {
        const newPatient = { id: String(MOCK_DATA.patients.length + 1), fullName: data.fullName, gender: data.gender, valveType: data.valveType };
        MOCK_DATA.patients.push(newPatient);
        setPatients([...MOCK_DATA.patients]);
        setSuccess('Patient created successfully! (OFFLINE MODE)');
        setCurrentView('patients');
        setLoading(false);
      }, 500);
      return;
    }


    const doctorId = localStorage.getItem('userId');
    const params = new URLSearchParams({ email: data.email, password: data.password, docId: doctorId });
    const body = { fullName: data.fullName, age: Number(data.age), weight: Number(data.weight), gender: data.gender, valveType: data.valveType, valvePosition: data.valvePosition, inrMax: Number(data.inrMax), inrMin: Number(data.inrMin), warfarine: Number(data.warfarine), warfarineTime: data.warfarineTime };

    try {
      const response = await fetch(`http://65.2.83.110:8080/api/patient/new?${params}`, {
        method: 'POST', headers: getAuthHeaders(), body: JSON.stringify(body)
      });
      if (response.ok) {
        const created = await response.json();
        setSuccess(`Patient ${created.fullName} created successfully!`);
        const doctorId = localStorage.getItem('userId');
        await fetchPatients(doctorId);
        setCurrentView('patients');
      } else {
        setError(await response.text() || 'Failed to create patient.');
      }
    } catch { setError('Failed to create patient'); }
    finally { setLoading(false); }
  };

  const fetchRecords = async (patientId) => {
    try {
      setLoading(true);
      const res = await fetch(`http://65.2.83.110:8080/inr/id/${patientId}`);
      setRecords(await res.json());
    } catch (err) { console.error('Error fetching records:', err); }
    finally { setLoading(false); }
  };

  const normalizeSummaryData = (data) => {
    const grouped = {};
    data.forEach((item) => {
      const key = `${item.patientId}-${item.date}`;
      if (!grouped[key]) grouped[key] = { patientId: item.patientId, date: item.date, extraDose: [], vitaminK: [], medications: [], symptoms: [] };
      grouped[key].extraDose.push(...(item.extraDose || []));
      grouped[key].vitaminK.push(...(item.vitaminK || []));
      grouped[key].medications.push(...(item.medications || []));
      grouped[key].symptoms.push(...(item.symptoms || []));
    });
    const removeDups = (arr) => Array.from(new Map(arr.map(i => [i.id, i])).values());
    Object.values(grouped).forEach(g => {
      g.extraDose = removeDups(g.extraDose); g.vitaminK = removeDups(g.vitaminK);
      g.medications = removeDups(g.medications); g.symptoms = removeDups(g.symptoms);
    });
    return Object.values(grouped);
  };

  const fetchSummary = async (patientId) => {
    try {
      setLoading(true);
      const res = await fetch(`http://65.2.83.110:8080/tracker/patient/${patientId}`);
      setSummaryData(normalizeSummaryData(await res.json()));
    } catch (err) { console.error('Error fetching summary:', err); }
    finally { setLoading(false); }
  };

  const updateApproval = async (recordId, isApproved) => {
    try {
      await fetch(`http://65.2.83.110:8080/inr/${recordId}/status?isApproved=${isApproved}`, { method: 'PATCH' });
      await fetchRecords(selectedPatient.id);
    } catch (err) { console.error('Error updating approval:', err); }
  };

  const fetchRecovery = async (patientId) => {
    try {
      setLoading(true);
      const res = await fetch(`http://65.2.83.110:8080/health-factor/weekly/${patientId}`);
      setRecoveryData(await res.json());
    } catch (err) { console.error('Error fetching recovery data:', err); }
    finally { setLoading(false); }
  };

  const fetchReportData = async (patientId) => {
    try {
      setLoading(true);
      const [inrRes, trackerRes, actionRes] = await Promise.all([
        fetch(`http://65.2.83.110:8080/inr/id/${patientId}`),
        fetch(`http://65.2.83.110:8080/tracker/impact/history/${patientId}`),
        fetch(`http://65.2.83.110:8080/daily-action/report/${patientId}`),
      ]);
      const [inr, trackerHistory, actionHistory] = await Promise.all([
        inrRes.json(),
        trackerRes.json(),
        actionRes.json(),
      ]);
      setReportData({ inr: Array.isArray(inr) ? inr : [], trackerHistory: Array.isArray(trackerHistory) ? trackerHistory : [], actionHistory });
    } catch (err) { console.error('Error fetching report data:', err); }
    finally { setLoading(false); }
  };

  const handleAddRecord = async (formData) => {
    setError(null);
    setLoading(true);

    if (!isEndpointEnabled('addRecord')) {
      setTimeout(() => {
        const newRecord = { id: String(MOCK_DATA.records.length + 1), inr: formData.inr, dose: formData.dose, notes: formData.notes, recordDate: new Date().toISOString().split('T')[0], patient: { fullName: selectedPatient.fullName } };
        MOCK_DATA.records.push(newRecord);
        setRecords(MOCK_DATA.records.filter(r => r.patientId === selectedPatient.id));
        setSuccess('Record added successfully! (OFFLINE MODE)');
        setCurrentView('records');
        setLoading(false);
      }, 500);
      return;
    }

    const params = new URLSearchParams({ patientId: selectedPatient.id, doctorId: localStorage.getItem('userId'), inr: formData.inr, dose: formData.dose, notes: formData.notes || '' });
    try {
      const response = await fetch(`${API_CONFIG.baseUrl}/doctor/add-record?${params}`, { method: 'POST', headers: getAuthHeaders() });
      if (response.ok) {
        setSuccess(await response.text());
        await fetchRecords(selectedPatient.id);
        setCurrentView('records');
      } else {
        setError(await response.text());
      }
    } catch { setError('Failed to add record'); }
    finally { setLoading(false); }
  };

  const handleViewAllRecords = async () => {
    if (!isEndpointEnabled('fetchRecords')) {
      setTimeout(() => { setRecords(MOCK_DATA.records); setCurrentView('records'); }, 300);
      return;
    }
    try {
      setLoading(true);
      const allRecords = [];
      for (const patient of patients) {
        const response = await fetch(`${API_CONFIG.baseUrl}/doctor/records/${patient.id}`, { headers: getAuthHeaders() });
        if (response.ok) allRecords.push(...await response.json());
      }
      setRecords(allRecords);
      setCurrentView('records');
    } catch { setError('Failed to fetch records'); }
    finally { setLoading(false); }
  };

  // ========== LOGIN SCREEN ==========
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 flex items-center justify-center p-4">
        {error && <Alert type="error" message={error} onClose={() => setError(null)} />}
        {success && <Alert type="success" message={success} onClose={() => setSuccess(null)} />}
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8">
          <div className="text-center mb-8">
            <div className="bg-gradient-to-r from-blue-600 to-purple-600 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
              <Activity className="text-white" size={32} />
            </div>
            <h1 className="text-3xl font-bold text-gray-800 mb-2">Healthcare Portal</h1>
            <p className="text-gray-600">Admin & Doctor Management System</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
              <input
                type="text"
                name="email"
                placeholder="your-email@hospital.com"
                onChange={(e) => setLoginErrors(prev => ({ ...prev, email: validateEmail(e.target.value) ? '' : 'Please enter a valid email address.' }))}
                className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none ${loginErrors.email ? 'border-red-400' : 'border-gray-300'}`}
                required
              />
              {loginErrors.email && <p className="mt-1 text-xs text-red-600">{loginErrors.email}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Password</label>
              <input type="password" name="password" placeholder="Enter your password"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none" required />
            </div>
            <button type="submit" disabled={loading}
              className="w-full bg-gradient-to-r from-blue-600 to-purple-600 text-white py-3 rounded-lg font-semibold hover:shadow-lg transform hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed">
              {loading ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
          <div className="mt-6 p-4 bg-blue-50 rounded-lg">
            <p className="text-sm text-gray-700 mb-2"><strong>Using Basic Authentication</strong></p>
            <p className="text-xs text-gray-600">All requests are authenticated with your credentials</p>
          </div>
          <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-gray-700">API Configuration</p>
              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${API_CONFIG.isOnline ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {API_CONFIG.isOnline ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
            <div className="text-xs text-gray-600 space-y-1">
              <p><strong>Base URL:</strong> {API_CONFIG.baseUrl}</p>
              <details className="mt-2">
                <summary className="cursor-pointer text-blue-600 hover:text-blue-800 font-semibold">Endpoint Status</summary>
                <div className="mt-2 pl-4 space-y-1">
                  {Object.entries(API_CONFIG.endpoints).map(([key, value]) => (
                    <div key={key} className="flex items-center justify-between">
                      <span className="text-gray-600">{key}</span>
                      <span className={`px-2 py-0.5 rounded text-xs ${value && API_CONFIG.isOnline ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                        {value && API_CONFIG.isOnline ? '✓' : '✗'}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ========== SIDEBAR ==========
  const Sidebar = () => {
    const adminMenuItems = [
      { id: 'dashboard', label: 'Dashboard', icon: Activity },
      { id: 'doctors', label: 'Doctors', icon: Stethoscope },
      { id: 'create-doctor', label: 'Add Doctor', icon: UserPlus },
    ];
    const doctorMenuItems = [
      { id: 'dashboard', label: 'Dashboard', icon: Activity },
      { id: 'patients', label: 'My Patients', icon: Users },
      { id: 'create-patient', label: 'Add Patient', icon: UserPlus },
      { id: 'records', label: 'Medical Records', icon: FileText },
    ];
    const menuItems = currentUser.role === 'ADMIN' ? adminMenuItems : doctorMenuItems;

    return (
      <div className={`${sidebarOpen ? 'w-64' : 'w-0'} bg-gradient-to-b from-gray-900 to-gray-800 text-white transition-all duration-300 overflow-hidden`}>
        <div className="p-6">
          <div className="flex items-center gap-3 mb-8">
            <div className="bg-gradient-to-r from-blue-500 to-purple-500 w-10 h-10 rounded-lg flex items-center justify-center">
              <Activity size={24} />
            </div>
            <div>
              <h2 className="font-bold text-lg">MediPortal</h2>
              <p className="text-xs text-gray-400">{currentUser.role}</p>
            </div>
          </div>
          <nav className="space-y-2">
            {menuItems.map(item => (
              <button key={item.id}
                onClick={() => { setCurrentView(item.id); if (item.id === 'records' && currentUser.role === 'DOCTOR') handleViewAllRecords(); }}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${currentView === item.id ? 'bg-gradient-to-r from-blue-600 to-purple-600 shadow-lg' : 'hover:bg-gray-700'}`}>
                <item.icon size={20} />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
          <button
            onClick={() => { setCurrentUser(null); setCredentials(null); setDoctors([]); setPatients([]); setRecords([]); setCurrentView('login'); }}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-red-600 transition-all mt-8">
            <LogOut size={20} />
            <span>Logout</span>
          </button>
        </div>
      </div>
    );
  };

  // ========== DASHBOARD ==========
  const Dashboard = () => (
    <div>
      <h1 className="text-3xl font-bold text-gray-800 mb-8">Welcome, {currentUser.name}</h1>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {currentUser.role === 'ADMIN' ? (
          <>
            <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-2xl p-6 text-white shadow-xl">
              <Stethoscope className="mb-4" size={40} />
              <h3 className="text-4xl font-bold mb-2">{doctors.length}</h3>
              <p className="text-blue-100">Total Doctors</p>
            </div>
            <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-2xl p-6 text-white shadow-xl">
              <Users className="mb-4" size={40} />
              <h3 className="text-4xl font-bold mb-2">{doctors.reduce((sum, d) => sum + (d.patients || 0), 0)}</h3>
              <p className="text-purple-100">Total Patients</p>
            </div>
            <div className="bg-gradient-to-br from-pink-500 to-pink-600 rounded-2xl p-6 text-white shadow-xl">
              <FileText className="mb-4" size={40} />
              <h3 className="text-4xl font-bold mb-2">{records.length}</h3>
              <p className="text-pink-100">Medical Records</p>
            </div>
          </>
        ) : (
          <>
            <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-2xl p-6 text-white shadow-xl">
              <Users className="mb-4" size={40} />
              <h3 className="text-4xl font-bold mb-2">{patients.length}</h3>
              <p className="text-green-100">My Patients</p>
            </div>
            <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-2xl p-6 text-white shadow-xl">
              <FileText className="mb-4" size={40} />
              <h3 className="text-4xl font-bold mb-2">{records.length}</h3>
              <p className="text-blue-100">Medical Records</p>
            </div>
            <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-2xl p-6 text-white shadow-xl">
              <Calendar className="mb-4" size={40} />
              <h3 className="text-4xl font-bold mb-2">Today</h3>
              <p className="text-purple-100">{new Date().toLocaleDateString()}</p>
            </div>
          </>
        )}
      </div>
      <div className="bg-white rounded-2xl shadow-lg p-6">
        <h2 className="text-xl font-bold text-gray-800 mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {currentUser.role === 'ADMIN' ? (
            <>
              <button onClick={() => setCurrentView('create-doctor')} className="flex items-center gap-3 p-4 border-2 border-blue-200 rounded-xl hover:bg-blue-50 transition-all">
                <UserPlus className="text-blue-600" size={24} />
                <span className="font-semibold text-gray-700">Add New Doctor</span>
              </button>
              <button onClick={() => setCurrentView('doctors')} className="flex items-center gap-3 p-4 border-2 border-purple-200 rounded-xl hover:bg-purple-50 transition-all">
                <Stethoscope className="text-purple-600" size={24} />
                <span className="font-semibold text-gray-700">View All Doctors</span>
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setCurrentView('create-patient')} className="flex items-center gap-3 p-4 border-2 border-green-200 rounded-xl hover:bg-green-50 transition-all">
                <UserPlus className="text-green-600" size={24} />
                <span className="font-semibold text-gray-700">Add New Patient</span>
              </button>
              <button onClick={() => setCurrentView('patients')} className="flex items-center gap-3 p-4 border-2 border-blue-200 rounded-xl hover:bg-blue-50 transition-all">
                <Users className="text-blue-600" size={24} />
                <span className="font-semibold text-gray-700">View My Patients</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  // ========== DOCTORS LIST ==========
  const DoctorsList = () => (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold text-gray-800">All Doctors</h1>
        <button onClick={() => setCurrentView('create-doctor')}
          className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white px-6 py-3 rounded-lg font-semibold hover:shadow-lg transition-all">
          <Plus size={20} /> Add Doctor
        </button>
      </div>
      {loading ? (
        <div className="text-center py-12"><div className="animate-spin w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full mx-auto"></div><p className="mt-4 text-gray-600">Loading doctors...</p></div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {doctors.map(doctor => (
            <div key={doctor.id} className="bg-white rounded-2xl shadow-lg p-6 hover:shadow-xl transition-all">
              <div className="flex items-center gap-4 mb-4">
                <div className="bg-gradient-to-r from-blue-500 to-purple-500 w-16 h-16 rounded-full flex items-center justify-center text-white font-bold text-xl">
                  {doctor.fullName?.charAt(0) || 'D'}
                </div>
                <div>
                  <h3 className="font-bold text-lg text-gray-800">{doctor.fullName}</h3>
                  <p className="text-sm text-gray-600">{doctor.specialty}</p>
                </div>
              </div>
              <div className="space-y-2 text-sm text-gray-600">
                <p><strong>Phone:</strong> {doctor.phoneNumber}</p>
                <p><strong>Clinic:</strong> {doctor.clinicAddress}</p>
                <div className="mt-4 pt-4 border-t border-gray-200">
                  <span className="text-blue-600 font-semibold">ID: {doctor.id}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {!loading && doctors.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          <Stethoscope size={64} className="mx-auto mb-4 opacity-50" />
          <p className="text-lg">No doctors added yet</p>
          <button onClick={() => setCurrentView('create-doctor')} className="mt-4 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700">Add First Doctor</button>
        </div>
      )}
    </div>
  );

  // ========== PATIENTS LIST ==========
  const PatientsList = () => (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold text-gray-800">My Patients</h1>
        <button onClick={() => setCurrentView('create-patient')}
          className="flex items-center gap-2 bg-gradient-to-r from-green-600 to-blue-600 text-white px-6 py-3 rounded-lg font-semibold hover:shadow-lg transition-all">
          <Plus size={20} /> Add Patient
        </button>
      </div>
      {loading ? (
        <div className="text-center py-12"><div className="animate-spin w-12 h-12 border-4 border-green-600 border-t-transparent rounded-full mx-auto"></div><p className="mt-4 text-gray-600">Loading patients...</p></div>
      ) : patients.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {patients.map((patient) => (
            <div key={patient.id} className="bg-white rounded-2xl shadow-lg p-6 hover:shadow-xl transition-all">
              <div className="flex items-center gap-4 mb-4">
                <div className="bg-gradient-to-r from-green-500 to-blue-500 w-16 h-16 rounded-full flex items-center justify-center text-white font-bold text-xl">
                  {patient.fullName?.charAt(0) || 'P'}
                </div>
                <div>
                  <h2 className="font-bold text-lg text-gray-800">{patient.fullName}</h2>
                  <p className="text-sm text-gray-600">{patient.gender}</p>
                </div>
              </div>
              <div className="space-y-2 text-sm text-gray-600">
                <p><strong>Valve Type: {patient.valveType}</strong></p>
                <div className="mt-4 pt-4 border-t border-gray-200">
                  <span className="text-green-600 font-semibold">Patient ID: {patient.id}</span>
                </div>
              </div>
              <div className="flex gap-2 mt-4 flex-wrap">
                <button onClick={async () => { await fetchRecords(patient.id); setSelectedPatient(patient); setCurrentView('patient-records'); }}
                  className="flex-1 bg-purple-600 text-white py-2 rounded-lg hover:bg-purple-700 transition-all">View Records</button>
                <button onClick={async () => { await fetchSummary(patient.id); setSelectedPatient(patient); setCurrentView('patient-summary'); }}
                  className="flex-1 bg-orange-500 text-white py-2 rounded-lg hover:bg-orange-600 transition-all">Summary</button>
                <button onClick={async () => { await fetchRecovery(patient.id); setSelectedPatient(patient); setCurrentView('patient-recovery'); }}
                  className="flex-1 bg-teal-600 text-white py-2 rounded-lg hover:bg-teal-700 transition-all">Recovery</button>
                <button onClick={async () => { await fetchReportData(patient.id); setSelectedPatient(patient); setCurrentView('patient-reports'); }}
                  className="flex-1 bg-indigo-600 text-white py-2 rounded-lg hover:bg-indigo-700 transition-all">Reports</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 text-gray-500">
          <Users size={64} className="mx-auto mb-4 opacity-50" />
          <p className="text-lg">No patients assigned yet</p>
          <button onClick={() => setCurrentView('create-patient')} className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700">Add First Patient</button>
        </div>
      )}
    </div>
  );

  // ========== RECORDS LIST ==========
  const RecordsList = () => {
    const [statusFilter, setStatusFilter] = React.useState('all');

    const sorted = [...records].sort((a, b) => {
      const da = a.date || '', db = b.date || '';
      return db > da ? 1 : db < da ? -1 : 0;
    });

    const filtered = sorted.filter(record => {
      if (statusFilter === 'pending') return record.isApproved == null;
      if (statusFilter === 'approved') return record.isApproved === true;
      if (statusFilter === 'rejected') return record.isApproved === false;
      return true;
    });

    const filters = [
      { key: 'all', label: 'All', color: 'bg-gray-700 text-white', inactive: 'bg-gray-100 text-gray-600 hover:bg-gray-200' },
      { key: 'pending', label: 'Pending', color: 'bg-yellow-500 text-white', inactive: 'bg-yellow-50 text-yellow-700 hover:bg-yellow-100' },
      { key: 'approved', label: 'Approved', color: 'bg-green-600 text-white', inactive: 'bg-green-50 text-green-700 hover:bg-green-100' },
      { key: 'rejected', label: 'Rejected', color: 'bg-red-600 text-white', inactive: 'bg-red-50 text-red-700 hover:bg-red-100' },
    ];

    return (
      <div>
        <h1 className="text-3xl font-bold text-gray-800 mb-6">
          {selectedPatient ? `Medical Records for ${selectedPatient.fullName}` : 'All Medical Records'}
        </h1>
        {selectedPatient && (
          <button onClick={() => { setSelectedPatient(null); handleViewAllRecords(); }} className="mb-4 text-blue-600 hover:text-blue-800 font-semibold">
            ← Back to All Records
          </button>
        )}

        {/* Status Filter */}
        <div className="flex gap-2 mb-6 flex-wrap">
          {filters.map(f => (
            <button key={f.key} onClick={() => setStatusFilter(f.key)}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-all ${statusFilter === f.key ? f.color : f.inactive}`}>
              {f.label}
              <span className="ml-1.5 opacity-75 text-xs">
                ({f.key === 'all' ? records.length : records.filter(r =>
                  f.key === 'pending' ? r.isApproved == null :
                  f.key === 'approved' ? r.isApproved === true :
                  r.isApproved === false
                ).length})
              </span>
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-12"><div className="animate-spin w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full mx-auto"></div><p className="mt-4 text-gray-600">Loading records...</p></div>
        ) : (
          <div className="space-y-4">
            {filtered.map(record => (
              <div key={record.id} className={`bg-white rounded-2xl shadow-lg p-6 hover:shadow-xl transition-all border-l-4 ${record.isApproved === true ? 'border-green-500' : record.isApproved === false ? 'border-red-500' : 'border-yellow-400'}`}>
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="font-bold text-lg text-gray-800">{record.patient?.fullName || selectedPatient?.fullName || 'Patient'}</h3>
                    <p className="text-sm text-gray-600">by {record.doctorProfile?.fullName || currentUser.name}</p>
                  </div>
                  <div className="text-right">
                    <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-semibold block mb-2">
                      {record.date || new Date().toLocaleDateString()}
                    </span>
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${record.isApproved === true ? 'bg-green-100 text-green-700' : record.isApproved === false ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
                      {record.isApproved === true ? 'Approved' : record.isApproved === false ? 'Rejected' : 'Pending'}
                    </span>
                  </div>
                </div>
                <div className="space-y-3 text-gray-700">
                  <div><strong className="text-gray-900">INR:</strong><p className="mt-1">{record.inr}</p></div>
                  <div><strong className="text-gray-900">DOSE:</strong><p className="mt-1">{record.dose} mg</p></div>
                  {record.notes && <div><strong className="text-gray-900">Notes:</strong><p className="mt-1">{record.notes}</p></div>}
                </div>
                {record.isApproved == null && (
                  <div className="flex gap-3 mt-6">
                    <button onClick={() => updateApproval(record.id, true)} className="flex-1 bg-green-600 text-white py-2 rounded-lg hover:bg-green-700 transition-all">Approve</button>
                    <button onClick={() => updateApproval(record.id, false)} className="flex-1 bg-red-600 text-white py-2 rounded-lg hover:bg-red-700 transition-all">Reject</button>
                  </div>
                )}
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="text-center py-10 text-gray-400">No records match the selected filter</div>
            )}
          </div>
        )}
        {!loading && records.length === 0 && (
          <div className="text-center py-12 text-gray-500">
            <FileText size={64} className="mx-auto mb-4 opacity-50" />
            <p className="text-lg">No medical records added yet</p>
            {selectedPatient && <button onClick={() => setCurrentView('add-record')} className="mt-4 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700">Add First Record</button>}
          </div>
        )}
      </div>
    );
  };

  // ========== PATIENT SUMMARY ==========
  const PatientSummary = () => (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold text-gray-800">{selectedPatient?.fullName} - Behavioral Summary</h1>
        <button onClick={() => setCurrentView('patients')} className="bg-gray-500 text-white px-4 py-2 rounded-lg">Back</button>
      </div>
      {loading ? <div className="text-center py-12">Loading summary...</div> : summaryData.length > 0 ? (
        <div className="space-y-6">
          {summaryData.map((day, index) => (
            <div key={index} className="bg-white rounded-2xl shadow-lg p-6 border-l-4 border-blue-500">
              <h2 className="text-xl font-bold text-gray-700 mb-4">Date: {day.date}</h2>
              <div className="mb-4">
                <h3 className="font-semibold text-red-600">Extra Doses ({day.extraDose.length})</h3>
                {day.extraDose.map(dose => <p key={dose.id} className="text-sm text-gray-700">{dose.doseAmount}mg at {dose.time} — {dose.reason}</p>)}
              </div>
              <div className="mb-4">
                <h3 className="font-semibold text-green-600">Vitamin K Intake</h3>
                {day.vitaminK.map(v => <p key={v.id} className="text-sm text-gray-700">{v.weight} g</p>)}
              </div>
              <div className="mb-4">
                <h3 className="font-semibold text-blue-600">Medications ({day.medications.length})</h3>
                {day.medications.map(med => <p key={med.id} className="text-sm text-gray-700">{med.category} — {med.name} ({med.doseAndFreq})</p>)}
              </div>
              <div>
                <h3 className="font-semibold text-yellow-600">Symptoms ({day.symptoms.length})</h3>
                {day.symptoms.map(sym => <p key={sym.id} className="text-sm text-gray-700">{sym.sList || sym.slist}</p>)}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="text-center py-10 text-gray-500">No summary data available</div>}
    </div>
  );

  // ========== PATIENT RECOVERY ==========
  const PatientRecovery = () => {
    const calcImprovement = (before, after) => (!before || !after) ? 0 : ((after - before) / before * 100).toFixed(1);
    return (
      <div>
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold text-gray-800">{selectedPatient?.fullName} - Weekly Recovery</h1>
          <button onClick={() => setCurrentView('patients')} className="bg-gray-500 text-white px-4 py-2 rounded-lg">Back</button>
        </div>
        {loading ? <div className="text-center py-12">Loading recovery data...</div> : recoveryData.length > 0 ? (
          <div className="space-y-6">
            {recoveryData.map((week, index) => (
              <div key={index} className="bg-white rounded-2xl shadow-lg p-6 border-l-4 border-teal-500">
                <h2 className="text-xl font-bold text-gray-700 mb-6">Period: {week.period}</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-blue-50 rounded-xl p-4">
                    <h3 className="font-semibold text-blue-700">SpO2</h3>
                    <p className="text-sm">Before: {week.avgBeforeSpo2}%</p>
                    <p className="text-sm">After: {week.avgAfterSpo2}%</p>
                    <p className="font-bold mt-2 text-green-600">{calcImprovement(week.avgBeforeSpo2, week.avgAfterSpo2)}% Improvement</p>
                  </div>
                  <div className="bg-red-50 rounded-xl p-4">
                    <h3 className="font-semibold text-red-700">Heart Rate</h3>
                    <p className="text-sm">Before: {week.avgBeforeHr} bpm</p>
                    <p className="text-sm">After: {week.avgAfterHr} bpm</p>
                    <p className="font-bold mt-2 text-green-600">{calcImprovement(week.avgBeforeHr, week.avgAfterHr)}% Change</p>
                  </div>
                  <div className="bg-green-50 rounded-xl p-4">
                    <h3 className="font-semibold text-green-700">Run Activity</h3>
                    <p className="text-sm">Avg Distance: {week.avgRun} mins</p>
                    <p className="text-sm">Records: {week.recordCount}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : <div className="text-center py-10 text-gray-500">No recovery data available</div>}
      </div>
    );
  };

  // ========== PATIENT REPORTS ==========
  const PatientReports = () => {
    const sortDesc = (arr) => [...arr].sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));
    const inr = sortDesc(reportData.inr);
    const trackerHistory = sortDesc(reportData.trackerHistory);
    const actionHistory = reportData.actionHistory
      ? { ...reportData.actionHistory, reportItems: sortDesc(reportData.actionHistory.reportItems ?? []) }
      : null;

    const statusColor = (s) => {
      if (!s) return 'bg-gray-100 text-gray-600';
      if (s === 'ON_TIME') return 'bg-green-100 text-green-700';
      if (s === 'EARLY') return 'bg-blue-100 text-blue-700';
      if (s === 'LATE') return 'bg-yellow-100 text-yellow-700';
      if (s === 'MISSED') return 'bg-red-100 text-red-700';
      return 'bg-gray-100 text-gray-600';
    };

    const directionIcon = (d) => d === 'increase' ? '↑' : d === 'decrease' ? '↓' : '—';
    const directionColor = (d) => d === 'increase' ? 'text-red-600 font-bold' : d === 'decrease' ? 'text-blue-600 font-bold' : 'text-gray-500';

    const downloadSection = (sectionId, filename) => {
      const el = document.getElementById(sectionId);
      if (!el) return;
      const printWin = window.open('', '_blank', 'width=900,height=700');
      printWin.document.write(`
        <html><head><title>${filename}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 24px; color: #1a1a2e; }
          h1 { font-size: 20px; margin-bottom: 4px; }
          h2 { font-size: 15px; color: #555; margin-bottom: 16px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
          th { background: #4f46e5; color: white; padding: 8px 12px; text-align: left; }
          td { padding: 8px 12px; border-bottom: 1px solid #e5e7eb; }
          tr:nth-child(even) td { background: #f9fafb; }
          .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; }
          .green { background:#dcfce7; color:#166534; }
          .blue { background:#dbeafe; color:#1e40af; }
          .yellow { background:#fef9c3; color:#854d0e; }
          .red { background:#fee2e2; color:#991b1b; }
          .gray { background:#f3f4f6; color:#374151; }
          .up { color:#dc2626; font-weight:700; }
          .down { color:#2563eb; font-weight:700; }
          .footer { margin-top: 32px; font-size: 11px; color: #9ca3af; }
        </style></head><body>${el.innerHTML}</body></html>
      `);
      printWin.document.close();
      printWin.focus();
      setTimeout(() => { printWin.print(); printWin.close(); }, 400);
    };

    const reportDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

    return (
      <div>
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-800">{selectedPatient?.fullName} — Reports</h1>
            <p className="text-gray-500 mt-1 text-sm">Generated on {reportDate}</p>
          </div>
          <button onClick={() => setCurrentView('patients')} className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-5 py-2 rounded-lg font-semibold transition-all">← Back</button>
        </div>

        {loading ? (
          <div className="text-center py-20"><div className="animate-spin w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full mx-auto"></div><p className="mt-4 text-gray-500">Loading reports...</p></div>
        ) : (
          <div className="space-y-8">

            {/* ---- INR Report ---- */}
            <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-indigo-600 to-purple-600">
                <div>
                  <h2 className="text-xl font-bold text-white">INR Report</h2>
                  <p className="text-indigo-200 text-sm">{inr.length} records</p>
                </div>
                <button onClick={() => downloadSection('inr-report-print', `INR_Report_${selectedPatient?.fullName}`)}
                  className="flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg font-semibold text-sm transition-all">
                  ⬇ Download PDF
                </button>
              </div>
              <div id="inr-report-print" className="p-0">
                <div style={{ display: 'none' }} className="print-header">
                  <h1>INR Report — {selectedPatient?.fullName}</h1>
                  <h2>Patient ID: {selectedPatient?.id} &bull; Generated: {reportDate}</h2>
                </div>
                {inr.length === 0 ? (
                  <div className="text-center py-10 text-gray-400">No INR records found</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">#</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Date</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">INR Value</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Dose</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Action</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {inr.map((row, i) => (
                          <tr key={row.id} className="hover:bg-indigo-50 transition-colors">
                            <td className="px-6 py-4 text-gray-500">{i + 1}</td>
                            <td className="px-6 py-4 font-medium text-gray-800">{row.date}</td>
                            <td className="px-6 py-4">
                              <span className={`font-bold text-lg ${row.inr < 2 || row.inr > 3.5 ? 'text-red-600' : 'text-green-600'}`}>{row.inr}</span>
                            </td>
                            <td className="px-6 py-4 text-gray-600">{row.dose != null ? `${row.dose} mg` : <span className="text-gray-300">—</span>}</td>
                            <td className="px-6 py-4 text-gray-600">{row.action ?? <span className="text-gray-300">—</span>}</td>
                            <td className="px-6 py-4">
                              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                row.isApproved === true ? 'bg-green-100 text-green-700' :
                                row.isApproved === false ? 'bg-red-100 text-red-700' :
                                'bg-yellow-100 text-yellow-700'
                              }`}>
                                {row.isApproved === true ? 'Approved' : row.isApproved === false ? 'Rejected' : 'Pending'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* ---- Tracker History ---- */}
            <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-teal-600 to-cyan-600">
                <div>
                  <h2 className="text-xl font-bold text-white">Tracker Impact History</h2>
                  <p className="text-teal-200 text-sm">{trackerHistory.length} events</p>
                </div>
                <button onClick={() => downloadSection('tracker-report-print', `Tracker_History_${selectedPatient?.fullName}`)}
                  className="flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg font-semibold text-sm transition-all">
                  ⬇ Download PDF
                </button>
              </div>
              <div id="tracker-report-print">
                <div style={{ display: 'none' }}>
                  <h1>Tracker Impact History — {selectedPatient?.fullName}</h1>
                  <h2>Patient ID: {selectedPatient?.id} &bull; Generated: {reportDate}</h2>
                </div>
                {trackerHistory.length === 0 ? (
                  <div className="text-center py-10 text-gray-400">No tracker history found</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">#</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Date</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Primary Factor</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Secondary Factors</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Direction</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {trackerHistory.map((row, i) => (
                          <tr key={row.id} className="hover:bg-teal-50 transition-colors">
                            <td className="px-6 py-4 text-gray-500">{i + 1}</td>
                            <td className="px-6 py-4 font-medium text-gray-800">{row.date}</td>
                            <td className="px-6 py-4 text-gray-700">{row.primaryFac}</td>
                            <td className="px-6 py-4 text-gray-600">{row.secondory || <span className="text-gray-300">—</span>}</td>
                            <td className={`px-6 py-4 ${directionColor(row.direction)}`}>
                              {directionIcon(row.direction)} {row.direction}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* ---- Action History ---- */}
            <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-rose-600 to-pink-600">
                <div>
                  <h2 className="text-xl font-bold text-white">Daily Action History</h2>
                  <p className="text-rose-200 text-sm">
                    Adherence: <span className="font-bold text-white">{actionHistory?.adherencePercentage?.toFixed(1) ?? '0.0'}%</span>
                  </p>
                </div>
                <button onClick={() => downloadSection('action-report-print', `Action_History_${selectedPatient?.fullName}`)}
                  className="flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg font-semibold text-sm transition-all">
                  ⬇ Download PDF
                </button>
              </div>

              {/* Adherence Bar */}
              {actionHistory && (
                <div className="px-6 py-4 bg-gray-50 border-b border-gray-100">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-gray-600">Overall Treatment Adherence</span>
                    <span className={`text-sm font-bold ${actionHistory.adherencePercentage >= 70 ? 'text-green-600' : actionHistory.adherencePercentage >= 40 ? 'text-yellow-600' : 'text-red-600'}`}>
                      {actionHistory.adherencePercentage?.toFixed(1)}%
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-3">
                    <div
                      className={`h-3 rounded-full transition-all ${actionHistory.adherencePercentage >= 70 ? 'bg-green-500' : actionHistory.adherencePercentage >= 40 ? 'bg-yellow-500' : 'bg-red-500'}`}
                      style={{ width: `${Math.min(100, actionHistory.adherencePercentage || 0)}%` }}
                    />
                  </div>
                </div>
              )}

              <div id="action-report-print">
                <div style={{ display: 'none' }}>
                  <h1>Daily Action History — {selectedPatient?.fullName}</h1>
                  <h2>Patient ID: {selectedPatient?.id} &bull; Adherence: {actionHistory?.adherencePercentage?.toFixed(1)}% &bull; Generated: {reportDate}</h2>
                </div>
                {(!actionHistory?.reportItems || actionHistory.reportItems.length === 0) ? (
                  <div className="text-center py-10 text-gray-400">No action history found</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Date</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Stop Food</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Take Warfarin</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Start Food</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Stop Status</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Warfarin Status</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Start Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {actionHistory.reportItems.map((row, i) => (
                          <tr key={i} className="hover:bg-rose-50 transition-colors">
                            <td className="px-6 py-4 font-medium text-gray-800">{row.date}</td>
                            <td className="px-6 py-4 text-gray-600">{row.stopFoodTime ? row.stopFoodTime.slice(0, 5) : <span className="text-gray-300">—</span>}</td>
                            <td className="px-6 py-4 text-gray-600">{row.takeWarfarinTime ? row.takeWarfarinTime.slice(0, 5) : <span className="text-gray-300">—</span>}</td>
                            <td className="px-6 py-4 text-gray-600">{row.startFoodTime ? row.startFoodTime.slice(0, 5) : <span className="text-gray-300">—</span>}</td>
                            <td className="px-6 py-4">
                              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${statusColor(row.stopFoodStatus)}`}>{row.stopFoodStatus}</span>
                            </td>
                            <td className="px-6 py-4">
                              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${statusColor(row.takeWarfarinStatus)}`}>{row.takeWarfarinStatus}</span>
                            </td>
                            <td className="px-6 py-4">
                              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${statusColor(row.startFoodStatus)}`}>{row.startFoodStatus}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

          </div>
        )}
      </div>
    );
  };

  // ========== MAIN LAYOUT ==========
  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      {error && <Alert type="error" message={error} onClose={() => setError(null)} />}
      {success && <Alert type="success" message={success} onClose={() => setSuccess(null)} />}
      <Sidebar />
      <div className="flex-1 flex flex-col">
        <header className="bg-white shadow-sm p-4 flex items-center justify-between">
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 hover:bg-gray-100 rounded-lg transition-all">
            {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="font-semibold text-gray-800">{currentUser.name}</p>
              <p className="text-sm text-gray-600">{currentUser.role}</p>
            </div>
            <div className="w-10 h-10 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white font-bold">
              {currentUser.name.charAt(0)}
            </div>
          </div>
        </header>
        <main className="flex-1 p-8 overflow-auto">
          {currentView === 'dashboard' && <Dashboard />}
          {currentView === 'doctors' && <DoctorsList />}
          {currentView === 'create-doctor' && (
            <CreateDoctorForm
              onSubmit={handleCreateDoctor}
              loading={loading}
              onCancel={() => setCurrentView('doctors')}
              errors={doctorErrors}
              setErrors={setDoctorErrors}
            />
          )}
          {currentView === 'patients' && <PatientsList />}
          {currentView === 'create-patient' && (
            <CreatePatientForm
              onSubmit={handleCreatePatient}
              loading={loading}
              onCancel={() => setCurrentView('patients')}
            />
          )}
          {currentView === 'add-record' && (
            <AddRecordForm
              selectedPatient={selectedPatient}
              onSubmit={handleAddRecord}
              loading={loading}
              onCancel={() => { setSelectedPatient(null); setCurrentView('patients'); }}
            />
          )}
          {currentView === 'records' && <RecordsList />}
          {currentView === 'patient-records' && <RecordsList />}
          {currentView === 'patient-summary' && <PatientSummary />}
          {currentView === 'patient-recovery' && <PatientRecovery />}
          {currentView === 'patient-reports' && <PatientReports />}
        </main>
      </div>
    </div>
  );
};

export default AdminPortal;