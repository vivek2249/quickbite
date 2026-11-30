import axios from "axios";
const configuredApiUrl = import.meta.env.VITE_API_URL;
const apiBaseURL = configuredApiUrl
  ? `${/^https?:\/\//i.test(configuredApiUrl) ? "" : "https://"}${configuredApiUrl.replace(/\/$/, "")}${configuredApiUrl.endsWith("/api") ? "" : "/api"}`
  : "http://localhost:3000/api";
const api = axios.create({ baseURL: apiBaseURL });
api.interceptors.request.use(config => {
  const token = localStorage.getItem("quickbite_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export default api;
