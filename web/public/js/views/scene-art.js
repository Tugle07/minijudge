/* Khung cảnh "góc làm việc" vẽ bằng SVG — phong cách bán tả thực, tối, cinematic.
 * viewBox 1376×768 trùng hệ toạ độ SCENE nên màn hình/kệ sách HTML phủ lên khớp vị trí.
 * Ánh sáng chủ đạo: màn hình + đèn LED hắt sau màn hình. Ngày/đêm & rèm cửa đổi bằng class. */

export function sceneArtMarkup() {
  return `
  <svg class="scene-art" viewBox="0 0 1376 768" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <radialGradient id="wallLight" cx="0.5" cy="0.74" r="0.7">
        <stop class="wl-a" offset="0"/><stop class="wl-b" offset="0.55"/><stop class="wl-c" offset="1"/>
      </radialGradient>
      <linearGradient id="deskTop" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1c130b"/><stop offset="0.35" stop-color="#3a2717"/>
        <stop offset="1" stop-color="#4e3420"/>
      </linearGradient>
      <linearGradient id="deskFace" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#241910"/><stop offset="1" stop-color="#0a0704"/>
      </linearGradient>
      <radialGradient id="deskGlow" cx="0.5" cy="0" r="0.8">
        <stop class="dg-a" offset="0"/><stop class="dg-b" offset="1"/>
      </radialGradient>
      <radialGradient id="bias" cx="0.5" cy="0.5" r="0.5">
        <stop class="bias-a" offset="0"/><stop class="bias-b" offset="1"/>
      </radialGradient>
      <linearGradient id="skyNight" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#060f1e"/><stop offset="0.55" stop-color="#0e2238"/><stop offset="1" stop-color="#1d3a52"/>
      </linearGradient>
      <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7db6de"/><stop offset="0.5" stop-color="#bcdcec"/><stop offset="1" stop-color="#e7d6bd"/>
      </linearGradient>
      <linearGradient id="bezel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#20252c"/><stop offset="0.5" stop-color="#0a0d11"/><stop offset="1" stop-color="#03050700"/>
        <stop offset="1" stop-color="#05080b"/>
      </linearGradient>
      <linearGradient id="lapScreen" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#113246"/><stop offset="1" stop-color="#06131d"/>
      </linearGradient>
      <radialGradient id="vign" cx="0.5" cy="0.44" r="0.8">
        <stop offset="0.5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.82"/>
      </radialGradient>
      <filter id="soft" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="7"/>
      </filter>
      <filter id="bigsoft" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="26"/>
      </filter>
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.04 0"/>
      </filter>
    </defs>

    <!-- Tường, sáng dần về phía có đèn màn hình -->
    <rect x="0" y="0" width="1376" height="560" fill="#0a0e14"/>
    <rect x="0" y="0" width="1376" height="560" fill="url(#wallLight)"/>
    <!-- Quầng đèn LED xanh hắt lên tường sau màn hình -->
    <ellipse class="bias-glow" cx="686" cy="540" rx="520" ry="210" fill="url(#bias)" filter="url(#bigsoft)"/>

    <!-- CỬA SỔ (trái) -->
    <g class="window">
      <rect class="win-sky" x="86" y="78" width="250" height="320" rx="4"/>
      <g class="win-inner">
        <g class="stars">
          <circle cx="128" cy="120" r="1.5"/><circle cx="186" cy="104" r="1.1"/><circle cx="252" cy="138" r="1.7"/>
          <circle cx="300" cy="112" r="1.2"/><circle cx="156" cy="168" r="1.3"/><circle cx="286" cy="196" r="1.4"/>
          <circle cx="214" cy="128" r="1"/><circle cx="326" cy="158" r="1.2"/>
        </g>
        <circle class="orb-glow" data-scene="daynight" cx="284" cy="140" r="52" fill="#dfe9ff" opacity="0.25" filter="url(#soft)"/>
        <circle class="sky-orb" data-scene="daynight" cx="284" cy="140" r="24"/>
        <g class="skyline">
          <rect x="86" y="300" width="34" height="98"/><rect x="122" y="268" width="24" height="130"/>
          <rect x="150" y="318" width="28" height="80"/><rect x="184" y="248" width="20" height="150"/>
          <rect x="210" y="298" width="32" height="100"/><rect x="248" y="284" width="22" height="114"/>
          <rect x="276" y="312" width="28" height="86"/><rect x="308" y="272" width="28" height="126"/>
        </g>
        <g class="city-lights">
          <rect x="128" y="286" width="4" height="5"/><rect x="134" y="300" width="4" height="5"/>
          <rect x="190" y="266" width="4" height="5"/><rect x="194" y="290" width="4" height="5"/>
          <rect x="220" y="314" width="4" height="5"/><rect x="256" y="300" width="4" height="5"/>
          <rect x="318" y="288" width="4" height="5"/><rect x="286" y="330" width="4" height="5"/>
        </g>
      </g>
      <!-- ánh trời hắt vào mép trong khung + lên tường -->
      <rect class="win-spill" x="86" y="78" width="250" height="320" fill="#bcd8f0" opacity="0" filter="url(#bigsoft)"/>
      <g class="blind" data-scene="blind">
        <rect class="blind-body" x="86" y="78" width="250" height="10"/>
        <rect class="blind-pull" x="198" y="86" width="26" height="7" rx="3"/>
      </g>
      <rect class="win-frame" x="86" y="78" width="250" height="320" rx="4"/>
      <line class="win-mull" x1="211" y1="78" x2="211" y2="398"/>
      <line class="win-mull" x1="86" y1="238" x2="336" y2="238"/>
      <rect class="win-sill" x="74" y="398" width="274" height="14" rx="3"/>
    </g>

    <!-- TRANH SƠ ĐỒ MẠCH (phải) -->
    <g class="poster" data-scene="poster">
      <rect x="1124" y="30" width="206" height="214" rx="3" fill="#080b10" stroke="#242d39" stroke-width="8"/>
      <rect x="1124" y="30" width="206" height="214" rx="3" fill="none" stroke="#000" stroke-width="2" opacity="0.6"/>
      <g class="circuit" stroke="#39506a" stroke-width="2" fill="none">
        <path d="M1152 74 H1302 M1152 112 H1242 M1262 112 H1302 M1152 150 H1202 M1222 150 H1302 M1152 190 H1302"/>
        <path d="M1182 74 V190 M1242 74 V112 M1262 112 V190 M1302 74 V190"/>
      </g>
      <g class="circuit-node" fill="#4d6a8a"><circle cx="1182" cy="112" r="4"/><circle cx="1242" cy="150" r="4"/><circle cx="1262" cy="190" r="4"/></g>
    </g>

    <!-- BÀN: mặt bàn lùi sâu (phối cảnh), mặt trước, bóng -->
    <rect class="desk-top" x="0" y="548" width="1376" height="150" fill="url(#deskTop)"/>
    <rect class="desk-top-glow" x="0" y="548" width="1376" height="150" fill="url(#deskGlow)"/>
    <rect class="desk-grain" x="0" y="548" width="1376" height="150" filter="url(#grain)"/>
    <rect class="desk-face" x="0" y="696" width="1376" height="72" fill="url(#deskFace)"/>
    <rect class="desk-edge" x="0" y="696" width="1376" height="4" fill="#5a3d24" opacity="0.5"/>
    <!-- phản chiếu đèn trên mặt bàn -->
    <ellipse class="desk-reflect" cx="686" cy="612" rx="360" ry="54" fill="#1b6378" opacity="0.4" filter="url(#soft)"/>

    <!-- thảm lót chuột (hình thang: rộng hơn ở gần) -->
    <polygon class="mat" points="486,628 886,628 946,742 426,742" fill="#111418"/>
    <polygon class="mat-top" points="486,628 886,628 886,636 486,636" fill="#1a1e24"/>

    <!-- bóng đổ các vật -->
    <ellipse cx="686" cy="672" rx="150" ry="20" fill="#000" opacity="0.5" filter="url(#soft)"/>
    <ellipse cx="180" cy="648" rx="150" ry="18" fill="#000" opacity="0.45" filter="url(#soft)"/>
    <ellipse cx="1190" cy="650" rx="150" ry="18" fill="#000" opacity="0.45" filter="url(#soft)"/>

    <!-- LAPTOP (phải) -->
    <g class="laptop">
      <polygon points="1052,598 1326,598 1356,654 1022,654" fill="#171b22"/>
      <polygon points="1052,598 1326,598 1322,606 1056,606" fill="#2a303a"/>
      <rect x="1056" y="452" width="250" height="150" rx="6" fill="#0c1016"/>
      <rect x="1066" y="462" width="230" height="130" rx="3" fill="url(#lapScreen)"/>
      <g class="laptop-code" fill="#8fd9c0" opacity="0.75">
        <rect x="1076" y="474" width="66" height="4"/><rect x="1076" y="486" width="116" height="4"/>
        <rect x="1086" y="498" width="86" height="4"/><rect x="1086" y="510" width="134" height="4"/>
        <rect x="1076" y="522" width="56" height="4"/><rect x="1086" y="534" width="104" height="4"/>
        <rect x="1086" y="546" width="120" height="4"/>
      </g>
      <rect class="lap-rim" x="1056" y="452" width="250" height="150" rx="6" fill="none" stroke="#2bb6d6" stroke-width="1.5" opacity="0.45"/>
    </g>

    <!-- MÀN HÌNH CHÍNH: chân đế + viền (vùng code do HTML .scene-monitor phủ lên) -->
    <g class="monitor">
      <ellipse cx="686" cy="556" rx="120" ry="16" fill="#000" opacity="0.55" filter="url(#soft)"/>
      <rect x="664" y="498" width="44" height="60" rx="4" fill="#0e1218"/>
      <path d="M686 556 q-96 4 -150 44 q-6 6 4 8 h292 q10 -2 4 -8 q-54 -40 -150 -44 z" fill="#0c1016"/>
      <rect x="560" y="600" width="252" height="12" rx="6" fill="#161b22"/>
      <rect class="mon-bezel" x="390" y="210" width="591" height="293" rx="12" fill="url(#bezel)"/>
      <rect class="mon-rim" x="392" y="212" width="587" height="289" rx="11" fill="none" stroke="#2bb6d6" stroke-width="1.5" opacity="0.5"/>
    </g>

    <!-- BÀN PHÍM (hình thang, foreshortened) -->
    <g class="keyboard">
      <polygon points="548,648 828,648 862,712 514,712" fill="#12161d"/>
      <polygon points="548,648 828,648 826,656 550,656" fill="#20262f"/>
      <g class="keys" fill="#262d37">${keycaps()}</g>
    </g>
    <!-- CHUỘT -->
    <g class="mouse">
      <ellipse cx="928" cy="690" rx="26" ry="40" fill="#14181f"/>
      <ellipse cx="928" cy="678" rx="20" ry="26" fill="#1c222b"/>
      <rect x="926" y="668" width="3" height="16" rx="1.5" fill="#2bb6d6" opacity="0.5"/>
    </g>

    <rect x="0" y="0" width="1376" height="768" fill="url(#vign)"/>
    <rect x="0" y="0" width="1376" height="768" filter="url(#grain)" opacity="0.6"/>
  </svg>`;
}

function keycaps() {
  let out = '';
  for (let r = 0; r < 4; r++) {
    const inset = r * 5;
    const y = 656 + r * 13;
    for (let c = 0; c < 15; c++) {
      const x = 556 + inset + c * 20;
      out += `<rect x="${x}" y="${y}" width="15" height="9" rx="2"/>`;
    }
  }
  return out;
}
