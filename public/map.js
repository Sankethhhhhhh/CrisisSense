export function coordinates(latitude, longitude, location) {
  const latText = latitude.trim();
  const lonText = longitude.trim();
  if (!latText && !lonText) return null;
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!location || !latText || !lonText || !Number.isFinite(lat) || !Number.isFinite(lon) ||
      Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Enter a location and valid latitude and longitude.');
  return { lat, lon };
}

function bounds(values, limit) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = Math.max((high - low) * .15, .05);
  return [Math.max(-limit, low - padding), Math.min(limit, high + padding)];
}

export function renderMap(canvas, list, reports) {
  const pins = reports.filter(report => report.status === 'Confirmed' && report.data.location && report.coordinates);
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  canvas.hidden = !pins.length;
  list.replaceChildren();
  if (!pins.length) return;
  const palette = getComputedStyle(canvas);
  const [south, north] = bounds(pins.map(report => report.coordinates.lat), 90);
  const [west, east] = bounds(pins.map(report => report.coordinates.lon), 180);
  const padding = 45;
  const plotWidth = width - 2 * padding;
  const plotHeight = height - 2 * padding;
  context.clearRect(0, 0, width, height);
  context.font = '13px system-ui';
  context.strokeStyle = palette.getPropertyValue('--map-grid').trim();
  context.fillStyle = palette.getPropertyValue('--ink').trim();
  for (let index = 0; index <= 4; index++) {
    const fraction = index / 4;
    const x = padding + fraction * plotWidth;
    const y = padding + fraction * plotHeight;
    context.beginPath();
    context.moveTo(x, padding);
    context.lineTo(x, height - padding);
    context.moveTo(padding, y);
    context.lineTo(width - padding, y);
    context.stroke();
    context.fillText((west + fraction * (east - west)).toFixed(2), x - 16, height - 19);
    context.fillText((north - fraction * (north - south)).toFixed(2), 3, y + 4);
  }
  for (const [index, report] of pins.entries()) {
    const { lat, lon } = report.coordinates;
    const x = padding + (lon - west) / (east - west) * plotWidth;
    const y = padding + (north - lat) / (north - south) * plotHeight;
    context.fillStyle = palette.getPropertyValue('--button').trim();
    context.beginPath();
    context.arc(x, y, 11, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = palette.getPropertyValue('--button-ink').trim();
    context.fillText(String(index + 1), x - 4, y + 4);
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=14/' + lat + '/' + lon;
    link.textContent = report.data.location + ' (' + lat + ', ' + lon + ')';
    item.append(link);
    list.append(item);
  }
}
