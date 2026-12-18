// Era packs drive nation pools, spawn targets, and opening tech/rules.
// Lat/lon are Earth degrees; fromLatLon maps them onto the unit sphere.

export const eraPacks = {
  classical: {
    id: 'classical',
    name: '古典',
    blurb: '罗马、汉朝与诸强并立的古典世界',
    startEra: 3,
    startScience: 390,
    startPop: 4200,
    warBias: 1,
    nations: [
      { name: '罗马', color: '#c45c48', lat: 41.9, lon: 12.5 },
      { name: '汉朝', color: '#e85d4c', lat: 34.3, lon: 108.9 },
      { name: '安息', color: '#d4a24c', lat: 33.0, lon: 44.4 },
      { name: '孔雀王朝', color: '#f0a33a', lat: 25.6, lon: 85.1 },
      { name: '托勒密埃及', color: '#c9a227', lat: 31.2, lon: 29.9 },
      { name: '迦太基', color: '#8b6b4a', lat: 36.9, lon: 10.3 },
      { name: '塞琉古', color: '#7a9e5a', lat: 36.2, lon: 36.2 },
      { name: '贵霜', color: '#5aa6e8', lat: 34.5, lon: 69.2 }
    ]
  },
  ww2: {
    id: 'ww2',
    name: '二战',
    blurb: '工业列强对峙，战争烈度更高',
    startEra: 5,
    startScience: 940,
    startPop: 18000,
    warBias: 1.55,
    nations: [
      { name: '中国', color: '#e85d4c', lat: 35.0, lon: 105.0 },
      { name: '美国', color: '#4f7fd6', lat: 39.0, lon: -98.0 },
      { name: '苏联', color: '#c45c48', lat: 55.8, lon: 37.6 },
      { name: '英国', color: '#5aa6e8', lat: 52.5, lon: -1.5 },
      { name: '德国', color: '#8a8f98', lat: 51.2, lon: 10.5 },
      { name: '日本', color: '#d96b6b', lat: 36.0, lon: 138.0 },
      { name: '意大利', color: '#3db88a', lat: 42.5, lon: 12.5 },
      { name: '法国', color: '#6b8fd6', lat: 46.6, lon: 2.2 }
    ]
  },
  modern: {
    id: 'modern',
    name: '现代',
    blurb: '当代大国从石器时代起步，接近当前规则',
    startEra: 0,
    startScience: 0,
    startPop: 1600,
    warBias: 1,
    nations: [
      { name: '中国', color: '#e85d4c', lat: 35.0, lon: 105.0 },
      { name: '俄罗斯', color: '#5aa6e8', lat: 55.8, lon: 37.6 },
      { name: '印度', color: '#f0a33a', lat: 22.0, lon: 79.0 },
      { name: '埃及', color: '#d4a24c', lat: 26.8, lon: 30.8 },
      { name: '澳大利亚', color: '#3db88a', lat: -25.0, lon: 134.0 },
      { name: '美国', color: '#4f7fd6', lat: 39.0, lon: -98.0 },
      { name: '巴西', color: '#5ecf7a', lat: -14.0, lon: -51.0 },
      { name: '日本', color: '#d96b6b', lat: 36.0, lon: 138.0 },
      { name: '德国', color: '#8a8f98', lat: 51.2, lon: 10.5 },
      { name: '英国', color: '#6b8fd6', lat: 52.5, lon: -1.5 },
      { name: '法国', color: '#7aa2e8', lat: 46.6, lon: 2.2 },
      { name: '土耳其', color: '#c9a227', lat: 39.0, lon: 35.0 }
    ]
  }
}

export const eraPackList = Object.values(eraPacks)
export const nationCounts = [2, 4, 6, 8, 12]

export function pickNations(pack, count) {
  const pool = pack.nations
  const n = Math.max(2, Math.min(count, pool.length))
  if (n >= pool.length) return pool.map(x => ({ ...x }))
  // Spread picks across the list so 4-nation games still feel global.
  const step = (pool.length - 1) / (n - 1)
  const picked = []
  for (let i = 0; i < n; i++) {
    const idx = Math.round(i * step)
    picked.push({ ...pool[idx] })
  }
  return picked
}
