export const COLORS = {
  background: '#0b0d12',
  floor: '#1b2133',
  wall: '#6878a3',
  core: '#4dffd0',
  drone: '#ff4d5e',
  player: '#ffd34d',
  playerShade: '#e0b52e',
  droneShade: '#d93a4a',
  white: '#ffffff',
  text: '#d7dbe6',
  textSoft: '#8a91a5',
};

function luminance(hex: string): number {
  const channel = (i: number): number => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
