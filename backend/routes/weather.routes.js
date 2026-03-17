const express = require('express');

module.exports = function weatherRoutes(deps) {
  const router = express.Router();
  const { authenticateToken } = deps;

  // Weather code to German description
  const weatherCodeMap = {
    0: 'Klar', 1: 'Klar', 2: 'Bewölkt', 3: 'Bedeckt',
    45: 'Nebel', 48: 'Nebel',
    51: 'Nieselregen', 53: 'Nieselregen', 55: 'Nieselregen',
    56: 'Gefrierender Nieselregen', 57: 'Gefrierender Nieselregen',
    61: 'Regen', 63: 'Regen', 65: 'Starkregen',
    66: 'Gefrierender Regen', 67: 'Gefrierender Regen',
    71: 'Schnee', 73: 'Schnee', 75: 'Starker Schnee',
    77: 'Schneekörner',
    80: 'Regenschauer', 81: 'Regenschauer', 82: 'Starke Schauer',
    85: 'Schneeschauer', 86: 'Schneeschauer',
    95: 'Gewitter', 96: 'Gewitter mit Hagel', 99: 'Gewitter mit Hagel'
  };

  const weatherCodeToIcon = (code) => {
    if (code <= 1) return '☀️';
    if (code <= 3) return '⛅';
    if (code <= 48) return '🌫️';
    if (code <= 57) return '🌧️';
    if (code <= 67) return '🌧️';
    if (code <= 77) return '❄️';
    if (code <= 82) return '🌦️';
    if (code <= 86) return '🌨️';
    return '⛈️';
  };

  // Geocoding cache (PLZ+Ort → lat/lng)
  const geoCache = new Map();

  // ════════════════════════════════════════════
  // GET /api/weather?city=Wien&zipCode=1010&date=2026-02-20
  // Holt Wetterdaten für 08:00, 13:00, 18:00
  // ════════════════════════════════════════════
  router.get('/api/weather', authenticateToken, async (req, res) => {
    try {
      const { city, zipCode, date, lat, lng } = req.query;

      if (!date) return res.status(400).json({ error: 'Datum fehlt' });

      let latitude = parseFloat(lat);
      let longitude = parseFloat(lng);

      // Wenn keine Koordinaten: Geocoding über Open-Meteo
      if (!latitude || !longitude) {
        const geoKey = `${zipCode || ''}_${city || ''}`;
        
        if (geoCache.has(geoKey)) {
          const cached = geoCache.get(geoKey);
          latitude = cached.lat;
          longitude = cached.lng;
        } else {
          // Nur Stadt für Geocoding verwenden (Open-Meteo versteht keine PLZ+Stadt Kombination)
          const searchTerm = city || zipCode || '';
          if (!searchTerm) return res.status(400).json({ error: 'Stadt/PLZ oder Koordinaten fehlen' });

          // Versuche zuerst nur mit Stadt, dann mit PLZ als Fallback
          let geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(searchTerm)}&count=3&language=de`;
          console.log(`🌍 Geocoding: ${searchTerm}`);
          
          const geoRes = await fetch(geoUrl);
          const geoData = await geoRes.json();

          if (!geoData.results || geoData.results.length === 0) {
            return res.status(404).json({ error: `Ort "${searchTerm}" nicht gefunden` });
          }

          latitude = geoData.results[0].latitude;
          longitude = geoData.results[0].longitude;
          geoCache.set(geoKey, { lat: latitude, lng: longitude, name: geoData.results[0].name });
          console.log(`📍 ${geoData.results[0].name}: ${latitude}, ${longitude}`);
        }
      }

      // Prüfe ob Datum in der Vergangenheit oder heute
      const targetDate = new Date(date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const isHistorical = targetDate < today;
      const isToday = targetDate.toDateString() === today.toDateString();

      let weatherUrl;
      if (isHistorical) {
        // Historical API (ab 1940)
        weatherUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${latitude}&longitude=${longitude}&start_date=${date}&end_date=${date}&hourly=temperature_2m,weathercode&timezone=Europe/Vienna`;
      } else {
        // Forecast API (heute + Zukunft)
        weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&start_date=${date}&end_date=${date}&hourly=temperature_2m,weathercode&timezone=Europe/Vienna`;
      }

      console.log(`🌤️ Wetter für ${date} (${isHistorical ? 'historisch' : 'forecast'})`);
      const weatherRes = await fetch(weatherUrl);
      
      if (!weatherRes.ok) {
        const errText = await weatherRes.text();
        console.error('Open-Meteo Fehler:', errText);
        return res.status(502).json({ error: 'Wetterdaten nicht verfügbar' });
      }

      const weatherData = await weatherRes.json();

      if (!weatherData.hourly || !weatherData.hourly.time) {
        return res.status(404).json({ error: 'Keine Wetterdaten für dieses Datum' });
      }

      // Extrahiere 08:00, 13:00, 18:00
      const hours = weatherData.hourly;
      const timeSlots = [
        { key: 'morning', label: '08:00', hour: 8 },
        { key: 'noon', label: '13:00', hour: 13 },
        { key: 'evening', label: '18:00', hour: 18 }
      ];

      const result = {};
      for (const slot of timeSlots) {
        const idx = hours.time.findIndex(t => {
          const h = new Date(t).getHours();
          return h === slot.hour;
        });

        if (idx !== -1) {
          const code = hours.weathercode[idx];
          result[slot.key] = {
            time: slot.label,
            code: weatherCodeMap[code] || 'Unbekannt',
            temp: Math.round(hours.temperature_2m[idx]),
            icon: weatherCodeToIcon(code),
            weatherCode: code
          };
        } else {
          result[slot.key] = { time: slot.label, code: 'Keine Daten', temp: null, icon: '❓' };
        }
      }

      res.json({
        date,
        location: { latitude, longitude, city: city || zipCode || '' },
        weather: result
      });

    } catch (error) {
      console.error('❌ Wetter-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ Weather Routes (1 Endpunkt)');
  return router;
};
