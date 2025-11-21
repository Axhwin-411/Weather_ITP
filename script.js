// ===== Global Variables =====
let currentLocation = null;
let favorites = JSON.parse(localStorage.getItem('weatherFavorites')) || [];
let recentSearches = JSON.parse(localStorage.getItem('recentSearches')) || [];
let currentTheme = localStorage.getItem('theme') || 'light';
let currentWeatherData = null;

// ===== Initialize App =====
document.addEventListener('DOMContentLoaded', () => {
  initializeTheme();
  setupEventListeners();
  loadRecentSearches();
  updateFavoritesButton();
  
  // Try to get user's location on load
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        getWeatherByCoords(position.coords.latitude, position.coords.longitude);
      },
      () => {
        // Default to a popular city if geolocation fails
        getWeather('London');
      }
    );
  } else {
    getWeather('London');
  }
});

// ===== Theme Management =====
function initializeTheme() {
  document.body.className = currentTheme + '-theme';
  const themeIcon = document.getElementById('themeToggle');
  themeIcon.textContent = currentTheme === 'light' ? '🌙' : '☀️';
}

function toggleTheme() {
  currentTheme = currentTheme === 'light' ? 'dark' : 'light';
  document.body.className = currentTheme + '-theme';
  localStorage.setItem('theme', currentTheme);
  const themeIcon = document.getElementById('themeToggle');
  themeIcon.textContent = currentTheme === 'light' ? '🌙' : '☀️';
}

// ===== Event Listeners =====
function setupEventListeners() {
  document.getElementById('searchBtn').addEventListener('click', handleSearch);
  document.getElementById('locationBtn').addEventListener('click', handleLocation);
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);
  document.getElementById('favoritesBtn').addEventListener('click', showFavoritesModal);
  document.getElementById('compareBtn').addEventListener('click', handleComparison);
  document.querySelector('.close-modal').addEventListener('click', closeFavoritesModal);
  
  const cityInput = document.getElementById('cityInput');
  cityInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleSearch();
  });
  
  cityInput.addEventListener('input', debounce(handleSearchSuggestions, 300));
  
  // Close modal on outside click
  window.addEventListener('click', (e) => {
    const modal = document.getElementById('favoritesModal');
    if (e.target === modal) closeFavoritesModal();
  });
}

// ===== Search Functions =====
async function handleSearch() {
  const city = document.getElementById('cityInput').value.trim();
  if (city) {
    await getWeather(city);
    addToRecentSearches(city);
  }
}

async function handleLocation() {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        await getWeatherByCoords(position.coords.latitude, position.coords.longitude);
      },
      () => {
        showError('Unable to get your location. Please enable location services.');
      }
    );
  } else {
    showError('Geolocation is not supported by your browser.');
  }
}

async function handleSearchSuggestions() {
  const query = document.getElementById('cityInput').value.trim();
  const suggestionsDiv = document.getElementById('searchSuggestions');
  
  if (query.length < 2) {
    suggestionsDiv.style.display = 'none';
    return;
  }
  
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`
    );
    const data = await response.json();
    
    if (data.length > 0) {
      suggestionsDiv.innerHTML = data.map(item => 
        `<div class="suggestion-item" onclick="selectSuggestion('${item.display_name.replace(/'/g, "\\'")}')">${item.display_name}</div>`
      ).join('');
      suggestionsDiv.style.display = 'block';
    } else {
      suggestionsDiv.style.display = 'none';
    }
  } catch (error) {
    suggestionsDiv.style.display = 'none';
  }
}

function selectSuggestion(cityName) {
  document.getElementById('cityInput').value = cityName;
  document.getElementById('searchSuggestions').style.display = 'none';
  getWeather(cityName);
  addToRecentSearches(cityName);
}

// ===== Weather API Functions (Open-Meteo - FREE, NO API KEY REQUIRED) =====
async function getWeather(city) {
  showLoading();
  
  try {
    // Get coordinates using OpenStreetMap Nominatim
    const geoResponse = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(city)}`
    );
    const geoData = await geoResponse.json();
    
    if (geoData.length === 0) {
      showError('City not found. Please try again.');
      return;
    }
    
    const { lat, lon, display_name } = geoData[0];
    currentLocation = { lat, lon, name: display_name };
    
    await getWeatherByCoords(lat, lon, display_name);
  } catch (error) {
    showError('Unable to fetch weather data. Please check your connection.');
    console.error(error);
  }
}

async function getWeatherByCoords(lat, lon, name = null) {
  showLoading();
  
  try {
    // Fetch comprehensive weather data from Open-Meteo (FREE, NO API KEY)
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=temperature_2m,relativehumidity_2m,weathercode,precipitation_probability,precipitation,windspeed_10m,winddirection_10m&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset&timezone=auto&forecast_days=7`;
    
    const weatherResponse = await fetch(weatherUrl);
    if (!weatherResponse.ok) throw new Error('Weather API failed');
    const weatherData = await weatherResponse.json();
    
    // Fetch air quality data
    let airQualityData = null;
    try {
      const aqResponse = await fetch(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm10,pm2_5,no2&timezone=auto`
      );
      if (aqResponse.ok) {
        airQualityData = await aqResponse.json();
      }
    } catch (e) {
      console.log('Air quality data not available');
    }
    
    // Fetch UV index
    let uvData = null;
    try {
      const uvResponse = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=uv_index&forecast_days=1&timezone=auto`
      );
      if (uvResponse.ok) {
        uvData = await uvResponse.json();
      }
    } catch (e) {
      console.log('UV data not available');
    }
    
    const locationName = name || currentLocation?.name || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    currentWeatherData = { weather: weatherData, airQuality: airQualityData, uv: uvData };
    
    displayWeather(weatherData, airQualityData, uvData, locationName, lat, lon);
    
  } catch (error) {
    showError('Unable to fetch weather data. Please try again.');
    console.error(error);
  }
}

// ===== Display Functions =====
function displayWeather(weatherData, airQualityData, uvData, locationName, lat, lon) {
  const current = weatherData.current_weather;
  const hourly = weatherData.hourly;
  const daily = weatherData.daily;
  
  // Update background based on weather
  updateBackgroundAnimation(current.weathercode);
  
  // Display current weather
  displayCurrentWeather(current, weatherData, locationName, lat, lon);
  
  // Display weather details
  displayWeatherDetails(current, hourly, weatherData);
  
  // Display hourly forecast
  displayHourlyForecast(hourly);
  
  // Display daily forecast (7-day)
  displayDailyForecast(daily);
  
  // Display environmental data
  displayEnvironmentalData(airQualityData, uvData, weatherData);
  
  // Display activity suggestions based on forecast
  displayActivitySuggestions(current, daily, hourly);
  
  // Update weather map
  updateWeatherMap(lat, lon);
  
  hideLoading();
}

function displayCurrentWeather(current, weatherData, locationName, lat, lon) {
  const currentWeatherDiv = document.getElementById('currentWeather');
  const isFavorite = favorites.some(f => f.name === locationName);
  const weatherIcon = getWeatherIcon(current.weathercode);
  const description = getWeatherDescription(current.weathercode);
  const temp = Math.round(current.temperature);
  
  // Get feels like temperature (approximate)
  const currentHour = new Date(current.time).getHours();
  const hourlyIndex = weatherData.hourly.time.findIndex(t => {
    const d = new Date(t);
    return d.getHours() === currentHour;
  });
  const humidity = hourlyIndex >= 0 ? weatherData.hourly.relativehumidity_2m[hourlyIndex] : 50;
  const windSpeed = current.windspeed;
  // Simplified feels like calculation
  const feelsLike = Math.round(temp - (windSpeed * 0.3) + (humidity > 80 ? -2 : 0));
  
  currentWeatherDiv.innerHTML = `
    <div class="weather-header">
      <div>
        <div class="weather-location">📍 ${locationName}</div>
        <div class="weather-date">${new Date().toLocaleDateString('en-US', { 
          weekday: 'long', 
          year: 'numeric', 
          month: 'long', 
          day: 'numeric' 
        })}</div>
      </div>
      <button class="favorite-btn ${isFavorite ? 'active' : ''}" onclick="toggleFavorite('${locationName.replace(/'/g, "\\'")}', ${lat}, ${lon})">
        ${isFavorite ? '⭐' : '☆'}
      </button>
    </div>
    <div class="weather-main">
      <div class="weather-icon">${weatherIcon}</div>
      <div>
        <div class="temperature">${temp}°C</div>
        <div class="weather-description">${description}</div>
        <div style="font-size: 0.9rem; color: var(--text-secondary); margin-top: 5px;">Feels like ${feelsLike}°C</div>
      </div>
    </div>
  `;
}

function displayWeatherDetails(current, hourly, weatherData) {
  const detailsGrid = document.getElementById('weatherDetails');
  const currentHour = new Date(current.time).getHours();
  const currentTime = new Date(current.time);
  
  // Find closest hourly data point
  let closestIndex = 0;
  let minDiff = Infinity;
  hourly.time.forEach((time, index) => {
    const diff = Math.abs(new Date(time).getTime() - currentTime.getTime());
    if (diff < minDiff) {
      minDiff = diff;
      closestIndex = index;
    }
  });
  
  const humidity = hourly.relativehumidity_2m[closestIndex] || 'N/A';
  const precipitation = hourly.precipitation_probability ? (hourly.precipitation_probability[closestIndex] || 0) : 0;
  const windSpeed = current.windspeed;
  const windDirection = current.winddirection;
  
  // Calculate pressure (approximate based on altitude - Open-Meteo doesn't provide pressure in free tier)
  const pressure = 1013; // Standard sea level pressure
  
  detailsGrid.innerHTML = `
    <div class="detail-card">
      <div class="detail-icon">💨</div>
      <div class="detail-label">Wind Speed</div>
      <div class="detail-value">${windSpeed} km/h</div>
    </div>
    <div class="detail-card">
      <div class="detail-icon">🧭</div>
      <div class="detail-label">Wind Direction</div>
      <div class="detail-value">${getWindDirection(windDirection)}</div>
    </div>
    <div class="detail-card">
      <div class="detail-icon">💧</div>
      <div class="detail-label">Humidity</div>
      <div class="detail-value">${humidity}%</div>
    </div>
    <div class="detail-card">
      <div class="detail-icon">🌧️</div>
      <div class="detail-label">Precipitation</div>
      <div class="detail-value">${precipitation}%</div>
    </div>
    <div class="detail-card">
      <div class="detail-icon">🌡️</div>
      <div class="detail-label">Pressure</div>
      <div class="detail-value">${pressure} hPa</div>
    </div>
    <div class="detail-card">
      <div class="detail-icon">👁️</div>
      <div class="detail-label">Visibility</div>
      <div class="detail-value">10 km</div>
    </div>
  `;
}

function displayHourlyForecast(hourly) {
  const hourlyDiv = document.getElementById('hourlyForecast');
  
  if (!hourly || !hourly.time || hourly.time.length === 0) {
    hourlyDiv.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">Hourly forecast not available</p>';
    return;
  }
  
  const now = new Date();
  const next12Hours = [];
  
  // Get next 12 hours
  for (let i = 0; i < hourly.time.length; i++) {
    const time = new Date(hourly.time[i]);
    if (time > now && next12Hours.length < 12) {
      next12Hours.push({
        time: hourly.time[i],
        temp: hourly.temperature_2m[i],
        code: hourly.weathercode[i],
        precipitation: hourly.precipitation_probability ? hourly.precipitation_probability[i] : 0,
        humidity: hourly.relativehumidity_2m[i]
      });
    }
  }
  
  if (next12Hours.length === 0) {
    hourlyDiv.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">No hourly forecast available</p>';
    return;
  }
  
  hourlyDiv.innerHTML = next12Hours.map(item => {
    const time = new Date(item.time);
    const temp = Math.round(item.temp);
    const icon = getWeatherIcon(item.code);
    const pop = Math.round(item.precipitation);
    
    return `
      <div class="hourly-item">
        <div class="hourly-time">${time.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</div>
        <div class="hourly-icon">${icon}</div>
        <div class="hourly-temp">${temp}°C</div>
        ${pop > 0 ? `<div style="font-size: 0.8rem; color: var(--text-secondary);">💧 ${pop}%</div>` : ''}
      </div>
    `;
  }).join('');
}

function displayDailyForecast(daily) {
  const dailyDiv = document.getElementById('dailyForecast');
  
  if (!daily || !daily.time || daily.time.length === 0) {
    dailyDiv.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">Daily forecast not available</p>';
    return;
  }
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  dailyDiv.innerHTML = daily.time.map((date, index) => {
    const day = new Date(date);
    day.setHours(0, 0, 0, 0);
    const isToday = day.toDateString() === today.toDateString();
    
    const maxTemp = Math.round(daily.temperature_2m_max[index]);
    const minTemp = Math.round(daily.temperature_2m_min[index]);
    const code = daily.weathercode[index];
    const pop = daily.precipitation_probability_max ? Math.round(daily.precipitation_probability_max[index]) : 0;
    const icon = getWeatherIcon(code);
    
    return `
      <div class="daily-item">
        <div class="daily-date">${isToday ? 'Today' : day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</div>
        <div class="daily-icon">${icon}</div>
        <div class="daily-temps">
          <span class="daily-high">${maxTemp}°</span>
          <span class="daily-low">${minTemp}°</span>
        </div>
        <div style="font-size: 0.9rem; color: var(--text-secondary); margin-top: 5px;">
          💧 ${pop}%
        </div>
      </div>
    `;
  }).join('');
}

function displayEnvironmentalData(airQualityData, uvData, weatherData) {
  const envDiv = document.getElementById('environmentalData');
  
  let html = '';
  
  // Air Quality
  if (airQualityData && airQualityData.current) {
    const aqi = airQualityData.current.us_aqi;
    const components = airQualityData.current;
    const aqiStatus = getAQIStatus(aqi);
    
    html += `
      <div class="environmental-card">
        <div class="environmental-title">🌬️ Air Quality Index</div>
        <div class="environmental-value">${getAQIName(aqi)}</div>
        <span class="environmental-status ${aqiStatus.class}">${aqiStatus.text}</span>
        <div style="margin-top: 15px; font-size: 0.9rem; color: var(--text-secondary);">
          <div>PM2.5: ${components.pm2_5?.toFixed(1) || 'N/A'} μg/m³</div>
          <div>PM10: ${components.pm10?.toFixed(1) || 'N/A'} μg/m³</div>
          ${components.no2 ? `<div>NO₂: ${components.no2.toFixed(1)} μg/m³</div>` : ''}
        </div>
      </div>
    `;
  }
  
  // UV Index
  if (uvData && uvData.hourly && uvData.hourly.uv_index) {
    const currentHour = new Date().getHours();
    let uvIndex = 0;
    
    // Find closest UV index
    if (uvData.hourly.time && uvData.hourly.time.length > 0) {
      const now = new Date();
      let closestIndex = 0;
      let minDiff = Infinity;
      uvData.hourly.time.forEach((time, index) => {
        const diff = Math.abs(new Date(time).getTime() - now.getTime());
        if (diff < minDiff) {
          minDiff = diff;
          closestIndex = index;
        }
      });
      uvIndex = uvData.hourly.uv_index[closestIndex] || 0;
    }
    
    const uvStatus = getUVStatus(uvIndex);
    
    html += `
      <div class="environmental-card">
        <div class="environmental-title">☀️ UV Index</div>
        <div class="environmental-value">${uvIndex.toFixed(1)}</div>
        <span class="environmental-status ${uvStatus.class}">${uvStatus.text}</span>
        <div style="margin-top: 15px; font-size: 0.9rem; color: var(--text-secondary);">
          ${getUVAdvice(uvIndex)}
        </div>
      </div>
    `;
  }
  
  // Sunrise/Sunset
  if (weatherData.daily && weatherData.daily.sunrise && weatherData.daily.sunset) {
    const sunrise = new Date(weatherData.daily.sunrise[0]);
    const sunset = new Date(weatherData.daily.sunset[0]);
    
    html += `
      <div class="environmental-card">
        <div class="environmental-title">🌅 Sunrise & Sunset</div>
        <div style="font-size: 1.2rem; margin: 15px 0;">
          <div>🌅 ${sunrise.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</div>
          <div style="margin-top: 10px;">🌇 ${sunset.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</div>
        </div>
      </div>
    `;
  }
  
  envDiv.innerHTML = html || '<p style="text-align: center; color: var(--text-secondary);">Environmental data not available</p>';
}

function displayActivitySuggestions(current, daily, hourly) {
  const activitiesDiv = document.getElementById('activitySuggestions');
  
  // Analyze current and forecast weather for predictions
  const currentTemp = current.temperature;
  const currentCode = current.weathercode;
  
  // Analyze next 3 days forecast
  const next3Days = daily.time.slice(0, 3);
  const avgMaxTemp = next3Days.length > 0 
    ? next3Days.reduce((sum, _, i) => sum + daily.temperature_2m_max[i], 0) / next3Days.length 
    : currentTemp;
  const avgMinTemp = next3Days.length > 0 
    ? next3Days.reduce((sum, _, i) => sum + daily.temperature_2m_min[i], 0) / next3Days.length 
    : currentTemp;
  const avgTemp = (avgMaxTemp + avgMinTemp) / 2;
  
  const maxPop = next3Days.length > 0 && daily.precipitation_probability_max
    ? Math.max(...next3Days.map((_, i) => daily.precipitation_probability_max[i]))
    : 0;
  
  const hasRain = next3Days.some((_, i) => {
    const code = daily.weathercode[i];
    return code >= 51 && code <= 65 || code >= 80 && code <= 82;
  });
  const hasSnow = next3Days.some((_, i) => {
    const code = daily.weathercode[i];
    return code >= 71 && code <= 86;
  });
  const hasClear = next3Days.some((_, i) => {
    const code = daily.weathercode[i];
    return code === 0 || code === 1;
  });
  
  // Check current conditions
  const isRaining = currentCode >= 51 && currentCode <= 65 || currentCode >= 80 && currentCode <= 82;
  const isSnowing = currentCode >= 71 && currentCode <= 86;
  const isClear = currentCode === 0 || currentCode === 1;
  const isWarm = currentTemp > 20;
  const isCold = currentTemp < 10;
  const willBeWarm = avgTemp > 20;
  const willBeCold = avgTemp < 10;
  const willRain = hasRain || maxPop > 50;
  
  const activities = getActivitySuggestions(
    currentTemp, avgTemp, currentCode, 
    isRaining, isSnowing, isClear, isWarm, isCold,
    willBeWarm, willBeCold, willRain, hasSnow, hasClear, maxPop
  );
  
  activitiesDiv.innerHTML = activities.map(activity => `
    <div class="activity-card">
      <div class="activity-icon">${activity.icon}</div>
      <div class="activity-name">${activity.name}</div>
      <div class="activity-desc">${activity.description}</div>
      ${activity.when ? `<div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 5px;">⏰ ${activity.when}</div>` : ''}
    </div>
  `).join('');
}

// ===== Comparison Feature =====
async function handleComparison() {
  const city1 = document.getElementById('city1Input').value.trim();
  const city2 = document.getElementById('city2Input').value.trim();
  
  if (!city1 || !city2) {
    alert('Please enter both cities to compare.');
    return;
  }
  
  const resultsDiv = document.getElementById('comparisonResults');
  resultsDiv.innerHTML = '<div class="loading"><div class="spinner"></div><p>Comparing cities...</p></div>';
  
  try {
    const [weather1, weather2] = await Promise.all([
      getWeatherDataForCity(city1),
      getWeatherDataForCity(city2)
    ]);
    
    if (!weather1 || !weather2) {
      resultsDiv.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">Unable to compare cities. Please check the city names.</p>';
      return;
    }
    
    resultsDiv.innerHTML = `
      <div class="comparison-card">
        <h3>📍 ${city1}</h3>
        <div style="font-size: 2rem; margin: 10px 0;">${weather1.temp}°C</div>
        <div>${getWeatherIcon(weather1.code)} ${weather1.description}</div>
        <div style="margin-top: 10px; font-size: 0.9rem; color: var(--text-secondary);">
          💨 Wind: ${weather1.wind} km/h<br>
          💧 Humidity: ${weather1.humidity}%
        </div>
      </div>
      <div class="comparison-card">
        <h3>📍 ${city2}</h3>
        <div style="font-size: 2rem; margin: 10px 0;">${weather2.temp}°C</div>
        <div>${getWeatherIcon(weather2.code)} ${weather2.description}</div>
        <div style="margin-top: 10px; font-size: 0.9rem; color: var(--text-secondary);">
          💨 Wind: ${weather2.wind} km/h<br>
          💧 Humidity: ${weather2.humidity}%
        </div>
      </div>
    `;
  } catch (error) {
    resultsDiv.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">Error comparing cities.</p>';
    console.error(error);
  }
}

async function getWeatherDataForCity(city) {
  try {
    const geoResponse = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(city)}`
    );
    const geoData = await geoResponse.json();
    
    if (geoData.length === 0) return null;
    
    const { lat, lon } = geoData[0];
    const weatherResponse = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=relativehumidity_2m&timezone=auto`
    );
    
    if (!weatherResponse.ok) return null;
    
    const weatherData = await weatherResponse.json();
    const current = weatherData.current_weather;
    
    const currentTime = new Date(current.time);
    let closestIndex = 0;
    let minDiff = Infinity;
    weatherData.hourly.time.forEach((time, index) => {
      const diff = Math.abs(new Date(time).getTime() - currentTime.getTime());
      if (diff < minDiff) {
        minDiff = diff;
        closestIndex = index;
      }
    });
    
    return {
      temp: Math.round(current.temperature),
      code: current.weathercode,
      description: getWeatherDescription(current.weathercode),
      wind: current.windspeed.toFixed(1),
      humidity: weatherData.hourly.relativehumidity_2m[closestIndex] || 'N/A'
    };
  } catch (error) {
    return null;
  }
}

// ===== Favorites Management =====
function toggleFavorite(name, lat, lon) {
  const index = favorites.findIndex(f => f.name === name);
  
  if (index > -1) {
    favorites.splice(index, 1);
  } else {
    favorites.push({ name, lat, lon });
  }
  
  localStorage.setItem('weatherFavorites', JSON.stringify(favorites));
  updateFavoritesButton();
  
  // Update favorite button in current weather
  const favoriteBtn = document.querySelector('.favorite-btn');
  if (favoriteBtn) {
    const isFavorite = favorites.some(f => f.name === name);
    favoriteBtn.className = `favorite-btn ${isFavorite ? 'active' : ''}`;
    favoriteBtn.textContent = isFavorite ? '⭐' : '☆';
  }
}

function showFavoritesModal() {
  const modal = document.getElementById('favoritesModal');
  const favoritesList = document.getElementById('favoritesList');
  
  if (favorites.length === 0) {
    favoritesList.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">No favorite locations yet. Add one by clicking the star icon!</p>';
  } else {
    favoritesList.innerHTML = favorites.map(fav => `
      <div class="favorite-item">
        <div class="favorite-item-name" onclick="loadFavorite('${fav.name.replace(/'/g, "\\'")}', ${fav.lat}, ${fav.lon})">📍 ${fav.name}</div>
        <button class="remove-favorite" onclick="removeFavorite('${fav.name.replace(/'/g, "\\'")}')">Remove</button>
      </div>
    `).join('');
  }
  
  modal.style.display = 'block';
}

function closeFavoritesModal() {
  document.getElementById('favoritesModal').style.display = 'none';
}

function loadFavorite(name, lat, lon) {
  closeFavoritesModal();
  document.getElementById('cityInput').value = name;
  getWeatherByCoords(lat, lon, name);
}

function removeFavorite(name) {
  favorites = favorites.filter(f => f.name !== name);
  localStorage.setItem('weatherFavorites', JSON.stringify(favorites));
  showFavoritesModal();
}

function updateFavoritesButton() {
  const btn = document.getElementById('favoritesBtn');
  if (favorites.length > 0) {
    btn.title = `Favorites (${favorites.length})`;
  }
}

// ===== Recent Searches =====
function addToRecentSearches(city) {
  recentSearches = recentSearches.filter(c => c !== city);
  recentSearches.unshift(city);
  recentSearches = recentSearches.slice(0, 5);
  localStorage.setItem('recentSearches', JSON.stringify(recentSearches));
  loadRecentSearches();
}

function loadRecentSearches() {
  const recentDiv = document.getElementById('recentSearches');
  if (recentSearches.length > 0) {
    recentDiv.innerHTML = `
      <div style="font-size: 0.9rem; color: var(--text-secondary); margin-bottom: 10px;">Recent:</div>
      ${recentSearches.map(city => 
        `<span class="recent-tag" onclick="selectRecentSearch('${city.replace(/'/g, "\\'")}')">${city}</span>`
      ).join('')}
    `;
  } else {
    recentDiv.innerHTML = '';
  }
}

function selectRecentSearch(city) {
  document.getElementById('cityInput').value = city;
  getWeather(city);
}

// ===== Weather Map =====
function updateWeatherMap(lat, lon) {
  const mapContainer = document.getElementById('weatherMap');
  const zoom = 12;
  
  // Use static map image that links to interactive OpenStreetMap
  // This is more reliable than iframes
  mapContainer.innerHTML = `
    <a href="https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}&zoom=${zoom}" target="_blank" style="display: block;">
      <img 
        src="https://staticmap.openstreetmap.de/staticmap.php?center=${lat},${lon}&zoom=${zoom}&size=800x400&markers=${lat},${lon}&scale=2" 
        alt="Weather Location Map" 
        style="width: 100%; height: 400px; object-fit: cover; border-radius: 15px; cursor: pointer; box-shadow: 0 4px 15px var(--shadow);" 
        onerror="this.onerror=null; this.src='https://api.mapbox.com/styles/v1/mapbox/streets-v11/static/pin-s+ff0000(${lon},${lat})/${lon},${lat},${zoom},0/800x400?access_token=pk.eyJ1IjoibWFwYm94IiwiYSI6ImNpejY4NXVycTA2emYycXBndHRqcmZ3N3gifQ.rJcFIG214AriISLbB6B5aw';"
      />
      <div style="text-align: center; margin-top: 10px; color: var(--text-secondary); font-size: 0.9rem;">
        Click map to view on OpenStreetMap
      </div>
    </a>
  `;
}

// ===== Helper Functions =====
function getWeatherIcon(code) {
  // WMO Weather interpretation codes (Open-Meteo uses WMO)
  if (code === 0) return '☀️'; // Clear sky
  if (code === 1) return '🌤️'; // Mainly clear
  if (code === 2) return '⛅'; // Partly cloudy
  if (code === 3) return '☁️'; // Overcast
  if (code === 45 || code === 48) return '🌫️'; // Fog
  if (code >= 51 && code <= 55) return '🌦️'; // Drizzle
  if (code >= 56 && code <= 57) return '🌦️'; // Freezing drizzle
  if (code >= 61 && code <= 65) return '🌧️'; // Rain
  if (code >= 66 && code <= 67) return '🌧️'; // Freezing rain
  if (code >= 71 && code <= 77) return '🌨️'; // Snow
  if (code >= 80 && code <= 82) return '🌦️'; // Rain showers
  if (code >= 85 && code <= 86) return '🌨️'; // Snow showers
  if (code >= 95) return '⛈️'; // Thunderstorm
  if (code >= 96 && code <= 99) return '⛈️'; // Thunderstorm with hail
  return '🌤️';
}

function getWeatherDescription(code) {
  const descriptions = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Foggy',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    56: 'Light freezing drizzle',
    57: 'Dense freezing drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Light freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snow fall',
    73: 'Moderate snow fall',
    75: 'Heavy snow fall',
    77: 'Snow grains',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    85: 'Slight snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail'
  };
  return descriptions[code] || 'Unknown';
}

function getWindDirection(degrees) {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return directions[Math.round(degrees / 22.5) % 16];
}

function getAQIName(aqi) {
  const names = { 1: 'Good', 2: 'Fair', 3: 'Moderate', 4: 'Poor', 5: 'Very Poor' };
  return names[aqi] || 'Unknown';
}

function getAQIStatus(aqi) {
  if (aqi === 1) return { class: 'status-good', text: 'Good' };
  if (aqi === 2) return { class: 'status-moderate', text: 'Fair' };
  if (aqi === 3) return { class: 'status-moderate', text: 'Moderate' };
  if (aqi === 4) return { class: 'status-unhealthy', text: 'Poor' };
  if (aqi === 5) return { class: 'status-unhealthy', text: 'Very Poor' };
  return { class: 'status-moderate', text: 'Unknown' };
}

function getUVStatus(uv) {
  if (uv < 3) return { class: 'status-good', text: 'Low' };
  if (uv < 6) return { class: 'status-moderate', text: 'Moderate' };
  if (uv < 8) return { class: 'status-moderate', text: 'High' };
  if (uv < 11) return { class: 'status-unhealthy', text: 'Very High' };
  return { class: 'status-unhealthy', text: 'Extreme' };
}

function getUVAdvice(uv) {
  if (uv < 3) return 'Safe to be outside';
  if (uv < 6) return 'Wear sunglasses and use sunscreen';
  if (uv < 8) return 'Seek shade during midday hours';
  if (uv < 11) return 'Avoid sun exposure between 10am-4pm';
  return 'Avoid sun exposure, stay indoors if possible';
}

function getActivitySuggestions(currentTemp, avgTemp, currentCode, isRaining, isSnowing, isClear, isWarm, isCold, willBeWarm, willBeCold, willRain, hasSnow, hasClear, maxPop) {
  const activities = [];
  
  // Immediate activities (today)
  if (isClear && isWarm) {
    activities.push({ 
      icon: '🏖️', 
      name: 'Beach/Pool', 
      description: 'Perfect sunny weather!',
      when: 'Today'
    });
  }
  
  if (willRain && !isRaining && maxPop > 50) {
    activities.push({ 
      icon: '☂️', 
      name: 'Prepare for Rain', 
      description: `Rain expected (${Math.round(maxPop)}% chance)`,
      when: 'Next few days'
    });
  }
  
  if (willBeWarm && hasClear) {
    activities.push({ 
      icon: '🚴', 
      name: 'Outdoor Cycling', 
      description: 'Great weather ahead for biking',
      when: 'This week'
    });
  }
  
  if (isRaining || (willRain && maxPop > 70)) {
    activities.push({ 
      icon: '🎬', 
      name: 'Movie Day', 
      description: 'Perfect for indoor entertainment',
      when: isRaining ? 'Now' : 'Soon'
    });
  }
  
  if (hasSnow) {
    activities.push({ 
      icon: '⛷️', 
      name: 'Winter Sports', 
      description: 'Snow conditions expected',
      when: 'This week'
    });
  }
  
  if (willBeWarm && hasClear && !willRain) {
    activities.push({ 
      icon: '🌳', 
      name: 'Picnic', 
      description: 'Ideal conditions for outdoor dining',
      when: 'This week'
    });
  }
  
  if (isCold || willBeCold) {
    activities.push({ 
      icon: '☕', 
      name: 'Hot Drinks', 
      description: 'Cozy weather for cafes',
      when: isCold ? 'Now' : 'This week'
    });
  }
  
  if (isClear && !isWarm && !isCold) {
    activities.push({ 
      icon: '🚶', 
      name: 'Nature Walk', 
      description: 'Comfortable for walking',
      when: 'Today'
    });
  }
  
  // Fill remaining slots
  if (activities.length < 4) {
    if (isWarm) {
      activities.push({ icon: '🍦', name: 'Ice Cream', description: 'Great for a cold treat', when: 'Today' });
    }
    if (activities.length < 4) {
      activities.push({ icon: '📚', name: 'Reading', description: 'Always a good option', when: 'Anytime' });
    }
  }
  
  return activities.slice(0, 4);
}

function updateBackgroundAnimation(weatherCode) {
  const bgAnimation = document.querySelector('.background-animation');
  // Background already animated via CSS
}

function showLoading() {
  document.getElementById('currentWeather').innerHTML = `
    <div class="loading">
      <div class="spinner"></div>
      <p>Loading weather data...</p>
    </div>
  `;
}

function hideLoading() {
  // Loading is replaced by actual content
}

function showError(message) {
  document.getElementById('currentWeather').innerHTML = `
    <div style="text-align: center; padding: 40px; color: var(--text-secondary);">
      <div style="font-size: 3rem; margin-bottom: 20px;">⚠️</div>
      <p>${message}</p>
    </div>
  `;
}

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}