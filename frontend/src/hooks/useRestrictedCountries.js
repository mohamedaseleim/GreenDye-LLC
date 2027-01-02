import { useEffect, useState } from 'react';
import { loadPublicSettings, resetPublicSettings } from '../services/publicSettings';

// The countries the company does not serve, from the public settings. The
// server checks the country again on submit, so an empty list here only
// means the form cannot warn early.
export const resetRestrictedCountriesCache = () => {
  resetPublicSettings();
};

export default function useRestrictedCountries() {
  const [restricted, setRestricted] = useState([]);

  useEffect(() => {
    let active = true;
    loadPublicSettings().then(data => {
      if (active) setRestricted(data?.compliance?.restrictedCountries || []);
    });
    return () => {
      active = false;
    };
  }, []);

  return restricted;
}
