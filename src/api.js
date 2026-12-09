
import axios from "axios";
import Swal from "sweetalert2";

const API = axios.create({
    baseURL: window.APP_CONFIG.API_BASE_URL,
    timeout: 30000,
    headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
    }
});

// ======================
// Request Interceptor
// ======================
API.interceptors.request.use(
    (config) => {
        let user = null;

        try {
            user = JSON.parse(sessionStorage.getItem("user"));
        } catch {
            user = null;
        }

        if (user?.sessionId) {
            config.headers["SessionId"] = user.sessionId;
        }

        return config;
    },
    (error) => Promise.reject(error)
);

// ======================
// Response Interceptor
// ======================
API.interceptors.response.use(
    (response) => response,

    async (error) => {

        const requestUrl = (
            error.config?.url || ""
        ).toLowerCase();

        // IMPORTANT:
        // Do not treat invalid login credentials as session expiry.
        if (
            requestUrl.includes("/auth/login")
        ) {
            return Promise.reject(error);
        }

        // Ignore heartbeat when user already logged out
        if (
            requestUrl.includes("/auth/heartbeat") &&
            !sessionStorage.getItem("user")
        ) {
            return Promise.reject(error);
        }

        // Handle actual session expiration
        if (error.response?.status === 401) {

            // Prevent multiple session-expired alerts
            if (sessionStorage.getItem("sessionExpiryHandled") === "true") {
                return Promise.reject(error);
            }

            sessionStorage.setItem("sessionExpiryHandled", "true");

            sessionStorage.removeItem("user");

            await Swal.fire({
                icon: "warning",
                title: "Session Expired",
                text: "Your session has expired",
                confirmButtonText: "OK",
                allowOutsideClick: false
            });

            window.location.href = "/#/login";
        }

        return Promise.reject(error);
    }
);

export default API;
