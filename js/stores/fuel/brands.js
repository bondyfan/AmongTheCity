// Look these up only by the surveyed forecourt link. A business called
// "Shell" elsewhere in town must never become a filling station.
function shop(id, label, bg, fg, accent, cafe) {
  return {
    id: 'fuel-' + id, kind: 'fuel', label, cafe, hours: [0, 24],
    arch: { style: 'pavilion', hF: 4.42, glassF: .92, glassS: .27,
      wall: 0xdddcd5, base: 0x41494b, frame: 0x222b30, roof: 0x808689,
      band: bg, bandH: .84, door: 'centre', doorW: 2.45 },
    sign: { bg, fg, rule: accent, text: label + '  /  SHOP' },
  };
}

export const fuelChains = [
  shop('benzina', 'ORLEN', 0xca152f, 0xffffff, 0xf3b22c, 'Stop Cafe'),
  shop('mol', 'MOL', 0x116c43, 0xffffff, 0xbada3a, 'Fresh Corner'),
  shop('omv', 'OMV', 0x03478f, 0xffffff, 0xa5cc24, 'VIVA'),
  shop('shell', 'Shell', 0xffc72a, 0xb91821, 0xd72722, 'Café'),
  shop('eurooil', 'EuroOil', 0x2053a2, 0xffffff, 0xffce34, 'Káva'),
  shop('ono', 'Tank ONO', 0xb52328, 0xffffff, 0xffd12a, 'Bistro'),
  shop('jina', 'NONSTOP', 0x125066, 0xffffff, 0xffac38, 'Bistro'),
];
export const fuelChain = id => fuelChains.find(c => c.id === id);
