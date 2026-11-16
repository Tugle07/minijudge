/* Khung cảnh "góc làm việc" vẽ hoàn toàn bằng SVG (không dùng ảnh).
 * viewBox 1376×768 trùng hệ toạ độ SCENE, nên màn hình/kệ sách HTML phủ lên khớp vị trí.
 * Ngày/đêm đổi bằng class .day trên .scene-art; mặt trời/mặt trăng và rèm cửa bấm/kéo được. */

export function sceneArtMarkup() {
  return `
  <svg class="scene-art" viewBox="0 0 1376 768" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
        <stop class="wall-a" offset="0"/><stop class="wall-b" offset="1"/>
      </linearGradient>
      <radialGradient id="bias" cx="0.5" cy="0.5" r="0.5">
        <stop class="bias-a" offset="0"/><stop class="bias-b" offset="1"/>
      </radialGradient>
      <linearGradient id="desk" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4a3220"/><stop offset="0.5" stop-color="#2e1f12"/><stop offset="1" stop-color="#1a1109"/>
      </linearGradient>
      <linearGradient id="deskface" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#201509"/><stop offset="1" stop-color="#0c0804"/>
      </linearGradient>
      <linearGradient id="skyNight" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0b1b33"/><stop offset="0.6" stop-color="#132a45"/><stop offset="1" stop-color="#23415c"/>
      </linearGradient>
      <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#8ec5e8"/><stop offset="0.55" stop-color="#cfe6f2"/><stop offset="1" stop-color="#ead9c2"/>
      </linearGradient>
      <linearGradient id="screenGlow" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#0e3a52"/><stop offset="1" stop-color="#071a28"/>
      </linearGradient>
      <radialGradient id="vign" cx="0.5" cy="0.46" r="0.75">
        <stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.72"/>
      </radialGradient>
    </defs>

    <!-- Tường -->
    <rect x="0" y="0" width="1376" height="600" fill="url(#wall)"/>
    <!-- Ánh đèn LED hắt sau màn hình -->
    <ellipse class="bias-glow" cx="686" cy="520" rx="470" ry="150" fill="url(#bias)"/>

    <!-- CỬA SỔ (trái) -->
    <g class="window">
      <rect class="win-sky" x="78" y="74" width="262" height="330" rx="6"/>
      <!-- bầu trời: ngày hoặc đêm nằm trong group, đổi bằng class -->
      <g class="win-inner">
        <!-- sao đêm -->
        <g class="stars">
          <circle cx="120" cy="120" r="1.6"/><circle cx="180" cy="100" r="1.2"/><circle cx="250" cy="140" r="1.8"/>
          <circle cx="300" cy="110" r="1.3"/><circle cx="150" cy="170" r="1.4"/><circle cx="280" cy="200" r="1.5"/>
          <circle cx="210" cy="130" r="1.1"/><circle cx="330" cy="160" r="1.3"/>
        </g>
        <!-- mặt trời / mặt trăng (bấm được) -->
        <circle class="sky-orb" data-scene="daynight" cx="285" cy="140" r="26"/>
        <!-- đường chân trời thành phố -->
        <g class="skyline">
          <rect x="78" y="300" width="36" height="104"/><rect x="118" y="270" width="26" height="134"/>
          <rect x="150" y="320" width="30" height="84"/><rect x="186" y="250" width="22" height="154"/>
          <rect x="214" y="300" width="34" height="104"/><rect x="254" y="285" width="24" height="119"/>
          <rect x="284" y="315" width="30" height="89"/><rect x="318" y="275" width="22" height="129"/>
        </g>
        <!-- đèn cửa sổ toà nhà (đêm) -->
        <g class="city-lights">
          <rect x="124" y="286" width="5" height="6"/><rect x="134" y="300" width="5" height="6"/>
          <rect x="192" y="266" width="5" height="6"/><rect x="196" y="290" width="5" height="6"/>
          <rect x="222" y="316" width="5" height="6"/><rect x="260" y="300" width="5" height="6"/>
          <rect x="324" y="290" width="5" height="6"/><rect x="290" y="330" width="5" height="6"/>
        </g>
      </g>
      <!-- rèm cuốn (kéo xuống để "đóng cửa sổ") -->
      <g class="blind" data-scene="blind">
        <rect class="blind-body" x="78" y="74" width="262" height="12"/>
        <rect class="blind-pull" x="196" y="84" width="26" height="8" rx="4"/>
      </g>
      <!-- khung + nẹp cửa -->
      <rect class="win-frame" x="78" y="74" width="262" height="330" rx="6"/>
      <line class="win-mull" x1="209" y1="74" x2="209" y2="404"/>
      <line class="win-mull" x1="78" y1="239" x2="340" y2="239"/>
    </g>

    <!-- TRANH SƠ ĐỒ MẠCH (phải) -->
    <g class="poster" data-scene="poster">
      <rect x="1120" y="24" width="210" height="220" rx="4" fill="#0a0e14" stroke="#2b3542" stroke-width="7"/>
      <g class="circuit" stroke="#3f5168" stroke-width="2" fill="none">
        <path d="M1150 70 H1300 M1150 110 H1240 M1260 110 H1300 M1150 150 H1200 M1220 150 H1300 M1150 190 H1300"/>
        <path d="M1180 70 V190 M1240 70 V110 M1260 110 V190 M1300 70 V190"/>
        <circle cx="1180" cy="110" r="5"/><circle cx="1240" cy="150" r="5"/><circle cx="1260" cy="190" r="5"/>
      </g>
    </g>

    <!-- BÀN -->
    <polygon class="desk-top" points="0,560 1376,560 1376,672 0,672" fill="url(#desk)"/>
    <polygon class="desk-shade" points="0,560 1376,560 1376,600 0,600" fill="#000" opacity="0.28"/>
    <rect class="desk-face" x="0" y="668" width="1376" height="100" fill="url(#deskface)"/>
    <!-- thảm lót chuột -->
    <rect x="470" y="628" width="560" height="120" rx="10" fill="#15181d" opacity="0.92"/>

    <!-- LAPTOP (phải) -->
    <g class="laptop">
      <polygon points="1050,600 1330,600 1352,660 1028,660" fill="#1a1f27"/>
      <rect x="1052" y="452" width="258" height="150" rx="6" fill="#0d1117"/>
      <rect x="1062" y="462" width="238" height="130" rx="3" fill="url(#screenGlow)"/>
      <g class="laptop-code" fill="#9fe0c7" opacity="0.8">
        <rect x="1072" y="474" width="70" height="4"/><rect x="1072" y="486" width="120" height="4"/>
        <rect x="1082" y="498" width="90" height="4"/><rect x="1082" y="510" width="140" height="4"/>
        <rect x="1072" y="522" width="60" height="4"/><rect x="1082" y="534" width="110" height="4"/>
      </g>
    </g>

    <!-- MÀN HÌNH CHÍNH: bệ + chân + viền (phần hiển thị code do HTML .scene-monitor phủ lên) -->
    <g class="monitor">
      <rect x="648" y="487" width="80" height="54" fill="#0c0f14"/>
      <path d="M686 541 q-70 10 -110 70 h220 q-40 -60 -110 -70 z" fill="#0b0e12"/>
      <rect class="mon-bezel" x="393" y="212" width="585" height="289" rx="10" fill="#05070a"/>
    </g>

    <!-- BÀN PHÍM -->
    <g class="keyboard">
      <rect x="548" y="676" width="330" height="70" rx="8" fill="#141821"/>
      <g fill="#20262f">
        ${keycaps()}
      </g>
    </g>
    <!-- CHUỘT -->
    <ellipse cx="960" cy="706" rx="26" ry="40" fill="#161a21"/>

    <!-- Vignette tối bốn góc -->
    <rect x="0" y="0" width="1376" height="768" fill="url(#vign)"/>
  </svg>`;
}

function keycaps() {
  let out = '';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 14; c++) {
      out += `<rect x="${560 + c * 22}" y="${686 + r * 15}" width="17" height="11" rx="2"/>`;
    }
  }
  return out;
}
