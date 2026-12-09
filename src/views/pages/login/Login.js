import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { CButton, CForm, CFormInput } from '@coreui/react';
import './Login.css'
import truckImg from '../../../assets/images/truck.png';
import API from '../../../api.js';
import { v4 as uuidv4 } from "uuid";

const Login = () => {

const [loginLoading, setLoginLoading] = useState(false)
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)
  const [form, setForm] = useState({
    username: '',
    password: '',
    mobilityWithoutCheck: false,
  })

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value })
  }

  function getDeviceId() {
    let id = localStorage.getItem("deviceId");
    if (!id) {
      id = uuidv4();
      localStorage.setItem("deviceId", id);
    }
    return id;
  }

  const handleLogin = async (e) => {
  e.preventDefault()

  if (loginLoading) return

  if (!form.username.trim() || !form.password) {
    toast.error('Please enter username & password')
    return
  }

  try {
    setLoginLoading(true)

    const request = {
      username: form.username.trim(),
      password: form.password,
      mobilityWithoutCheck: form.mobilityWithoutCheck,
      deviceId: getDeviceId()
    }

    const res = await API.post('/Auth/login', request)

    if (res.data.alreadyLoggedIn) {
      toast.warning(res.data.message)
      return
    }

    if (!res.data.user) {
      toast.error(res.data.message || 'Invalid username or password')
      return
    }

    const userData = {
      id: res.data.user.id,
      username: res.data.user.userName,
      departmentId: res.data.user.departmentId,
      departmentName: res.data.user.departmentName,
      gateId: res.data.user.gateId,
      sessionId: res.data.sessionId
    }

    sessionStorage.setItem('user', JSON.stringify(userData))
    window.dispatchEvent(new Event('storage'))

    toast.success('Login Successful')

    if (form.mobilityWithoutCheck) {
      navigate('/masters/users')
    } else {
      navigate('/m/send')
    }

  } catch (err) {
    const message =
      err.response?.data?.message ||
      'Invalid username or password'

    toast.error(message)

  } finally {
    setLoginLoading(false)
  }
}

  // const handleLogin = async (e) => {
  //   e.preventDefault()
  //    if (loginLoading) return
  //   if (!form.username || !form.password) {
  //     toast.error('Please enter username & password')
  //     return
  //   }
  //   try {
  // setLoginLoading(true)

  //     const request = {
  //       username: form.username,
  //       password: form.password,
  //       mobilityWithoutCheck: form.mobilityWithoutCheck,
  //       deviceId: getDeviceId()
  //     };
  //     const res = await API.post('/Auth/login', request);

  //     if (res.data.alreadyLoggedIn) {
  //       toast.warning(res.data.message);
  //       return;
  //     }

  //     if (!res.data.user) {
  //       toast.error(res.data.message || "Login Failed");
  //       return;
  //     }

  //     const userData = {
  //       id: res.data.user.id,
  //       username: res.data.user.userName,
  //       departmentId: res.data.user.departmentId,
  //       departmentName: res.data.user.departmentName,
  //       gateId: res.data.user.gateId,
  //       sessionId: res.data.sessionId
  //     };

  //     sessionStorage.setItem("user", JSON.stringify(userData))
  //     window.dispatchEvent(new Event('storage'))
  //     toast.success('Login Successful')
  //     const isMobile = !form.mobilityWithoutCheck
  //     if (form.mobilityWithoutCheck) {
  //       navigate('/masters/users')
  //     } else {
  //       navigate('/m/send')
  //     }
  //   } catch (err) {
  //     toast.error(
  //       err.response?.data?.message ||
  //       err.message ||
  //       "Login Failed"
  //     );
  //   }
  // }

  return (
    <div className="lg-root">
      <div className="lg-left">
        <img
          src={truckImg}
          alt="FORVIA"
          className="lg-truck-img"
        />
      </div>
      <div className="lg-right">
        <div className="lg-card">
          <div className="forvia-logo-circle">
            <div className="forvia-logo">
              F
              <span className="forvia-dot"></span>
            </div>
          </div>
          <h2 className="lg-title">
            Welcome Back!
          </h2>

          <p className="lg-subtitle">
            Sign in to continue to your Forvia Faurecia portal
          </p>

          <CForm onSubmit={handleLogin} className="lg-form">
            <div className="lg-field">
              <label className="lg-label">Username</label>
              <div className="lg-input-wrap">
                <svg
                  className="lg-input-icon"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <CFormInput
                  name="username"
                  placeholder="Enter User ID / Employee ID / Email / User Name"
                  value={form.username || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      username: e.target.value,
                    })
                  }
                  className="lg-input"
                  autoComplete="username"
                />
              </div>
            </div>




            <div className="lg-field">
              <label className="lg-label">Password</label>

              <div className="lg-input-wrap lg-password-wrap">
                <svg
                  className="lg-input-icon"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>

                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={form.password}
                  onChange={(e) =>
                    setForm(prev => ({
                      ...prev,
                      password: e.target.value
                    }))
                  }
                  placeholder="Enter your password"
                  className="form-control lg-input"
                  autoComplete="current-password"
                />

             <button
  type="button"
  className="lg-eye-btn"
  onMouseDown={(e) => e.preventDefault()}   // keeps focus in the input
  onClick={() => setShowPassword((prev) => !prev)}
  aria-pressed={showPassword}
  aria-label={showPassword ? 'Hide password' : 'Show password'}
  title={showPassword ? 'Hide password' : 'Show password'}
>
  {showPassword ? (
    /* password is visible → show "Hide" (eye-off) icon */
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    /* password is hidden → show "Show" (eye) icon */
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )}
</button>
              </div>
            </div>



            <div className="lg-mobility-row">
              <label className="lg-check-label">
                <input
                  type="checkbox"
                  name="mobilityWithoutCheck"
                  checked={form.mobilityWithoutCheck}
                  onChange={handleChange}
                  className="lg-checkbox"
                />
                For Mobility Without Check
              </label>
            </div>

          <CButton type="submit" className="lg-btn">
  SIGN IN &nbsp;→
</CButton>
          </CForm>
          <div className="lg-footer-info">
            <span className="lg-version">
              Version {window.APP_CONFIG?.APP_VERSION || '1.0.0'}
            </span>

            <span className="lg-build-date">
              Build Date: {__BUILD_DATE__}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
