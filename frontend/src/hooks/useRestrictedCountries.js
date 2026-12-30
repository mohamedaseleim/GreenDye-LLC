import { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

let cached = null;

// Loads the public settings once per page load. The server checks the
// country again on submit, so an empty list here only means the form cannot
// warn early.
const loadRestrictedCountries = () => {
  if (!cached) {
    cached = apiClient
      .get(`${API_URL}/api/settings/public`)
      .then(r => r.data?.data?.compliance?.restrictedCountries || [])
      .catch(() => {
        cached = null;
        return [];
      });
  }
  return cached;
};

export const resetRestrictedCountriesCache = () => {
  cached = null;
};

export default function useRestrictedCountries() {
  const [restricted, setRestricted] = useState([]);

  useEffect(() => {
    let active = true;
    loadRestrictedCountries().then(list => {
      if (active) setRestricted(list);
    });
    return () => {
      active = false;
    };
  }, []);

  return restricted;
}
