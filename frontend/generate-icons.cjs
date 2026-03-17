// Icon Generator Script
// Run this after build to generate PNG icons from SVG
// Usage: node generate-icons.js

const fs = require('fs');
const path = require('path');

const sizes = [72, 96, 128, 144, 152, 192, 384, 512];
const iconsDir = path.join(__dirname, 'public', 'icons');

// Simple SVG that works as icon
const generateSvgIcon = (size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#0284c7"/>
      <stop offset="100%" style="stop-color:#0369a1"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${size * 0.1875}" fill="url(#bg)"/>
  <g fill="white" transform="scale(${size/512})">
    <rect x="156" y="180" width="200" height="252" rx="8"/>
    <rect x="180" y="210" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="236" y="210" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="292" y="210" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="180" y="265" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="236" y="265" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="292" y="265" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="180" y="320" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="236" y="320" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="292" y="320" width="40" height="35" rx="4" fill="#0284c7"/>
    <rect x="226" y="375" width="60" height="57" rx="4" fill="#0369a1"/>
    <rect x="206" y="120" width="100" height="60" rx="8"/>
    <rect x="236" y="80" width="40" height="50" rx="4"/>
  </g>
  <circle cx="${size * 0.82}" cy="${size * 0.27}" r="${size * 0.098}" fill="#22c55e"/>
  <path d="M ${size * 0.77} ${size * 0.27} L ${size * 0.80} ${size * 0.30} L ${size * 0.87} ${size * 0.23}" stroke="white" stroke-width="${size * 0.02}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
</svg>`;

// Ensure directory exists
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

// Generate SVG icons for each size (these will be used as fallback)
sizes.forEach(size => {
  const svgContent = generateSvgIcon(size);
  const filename = `icon-${size}x${size}.svg`;
  fs.writeFileSync(path.join(iconsDir, filename), svgContent);
  console.log(`Generated: ${filename}`);
});

console.log('\\n✅ All icons generated!');
console.log('Note: For PNG icons, use a tool like sharp or canvas, or convert manually.');
