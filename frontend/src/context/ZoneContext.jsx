import { createContext, useContext, useEffect, useState } from 'react';
import { getZones } from '../api/client.js';

const ZoneContext = createContext({
  zones: [],
  selectedZoneId: '',
  setSelectedZoneId: () => {},
  selectedZone: null,
  zonesLoading: true,
  zonesError: '',
});

export function ZoneProvider({ children }) {
  const [zones, setZones] = useState([]);
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [zonesLoading, setZonesLoading] = useState(true);
  const [zonesError, setZonesError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await getZones();
        if (active) {
          setZones(res.items || []);
          setZonesError('');
        }
      } catch (err) {
        if (active) {
          setZonesError(err.message || 'Failed to load zones');
        }
      } finally {
        if (active) {
          setZonesLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selectedZone = zones.find((z) => String(z.id) === String(selectedZoneId)) || null;

  return (
    <ZoneContext.Provider
      value={{
        zones,
        selectedZoneId,
        setSelectedZoneId,
        selectedZone,
        zonesLoading,
        zonesError,
      }}
    >
      {children}
    </ZoneContext.Provider>
  );
}

export function useZone() {
  return useContext(ZoneContext);
}
