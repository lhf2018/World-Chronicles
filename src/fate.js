const eras = ['石器时代', '青铜时代', '铁器时代', '古典时代', '航海时代', '工业时代', '信息时代']

// Player-facing oracles pause the clock until a choice is made.
export const oracles = [
  {
    key: 'harvest',
    title: '丰收神谕',
    text: civ => `${civ.name}的祭司看见麦浪翻涌。你可以改写这一年的命运。`,
    choices: [
      { label: '赐下丰年', hint: '人口 +18%，动荡 -20', apply: (sim, civ) => {
        civ.population *= 1.18
        civ.unrest = Math.max(0, civ.unrest - 20)
        sim.event(civ, 'sun', '因神谕迎来大丰收')
      } },
      { label: '启迪学府', hint: '科研 +55，声望 +15', apply: (sim, civ) => {
        civ.science += 55
        civ.prestige += 15
        sim.event(civ, 'science', '因神谕扩建学府')
      } },
      { label: '铸兵备战', hint: '军力 +40，开拓加快两年', apply: (sim, civ) => {
        civ.military += 40
        civ.expansion += 2
        sim.event(civ, 'sword', '因神谕大举铸兵')
      } }
    ]
  },
  {
    key: 'border',
    title: '边境神谕',
    text: civ => `${civ.name}的斥候带回邻邦动静。一纸诏书即可改变大陆格局。`,
    choices: [
      { label: '强推扩张', hint: '立刻吞并 8 格无主地', apply: (sim, civ) => {
        for (let i = 0; i < 8; i++) sim.expand(civ)
        sim.event(civ, 'flag', '因神谕急速扩张边疆')
      } },
      { label: '安抚边民', hint: '动荡清零，开启黄金时代 35 年', apply: (sim, civ) => {
        civ.unrest = 0
        sim.beginAge(civ, 'golden', 35, '边民归心，迎来黄金时代')
      } },
      { label: '寻找对手', hint: '对最弱邻邦宣战', apply: (sim, civ) => {
        const foe = sim.weakestNeighbor(civ.id)
        if (foe) sim.declareWar(civ.id, foe.id, '神谕挑起战端')
        else sim.event(civ, 'sword', '边境无人可战，军心躁动')
      } }
    ]
  },
  {
    key: 'plague',
    title: '灾疫神谕',
    text: civ => `黑死的阴影笼罩${civ.name}。你会如何回应？`,
    choices: [
      { label: '封闭城邦', hint: '人口 -5%，但免疫本次瘟疫并降低动荡', apply: (sim, civ) => {
        civ.population *= .95
        civ.unrest = Math.max(0, civ.unrest - 25)
        civ.shield = sim.year + 25
        sim.event(civ, 'drop', '因神谕闭城防疫')
      } },
      { label: '献祭求雨', hint: '人口 -12%，换取云上花园式恩典 40 年', apply: (sim, civ) => {
        civ.population *= .88
        civ.garden = sim.year + 40
        sim.event(civ, 'leaf', '因神谕换取四十年风调雨顺')
      } },
      { label: '任其蔓延', hint: '本文明无事，全球进入寒冬 20 年', apply: (sim, civ) => {
        sim.winter = Math.max(sim.winter, 20)
        sim.event(civ, 'drop', '对灾疫袖手旁观，世界陷入寒冬')
      } }
    ]
  },
  {
    key: 'schism',
    title: '分裂神谕',
    text: civ => `${civ.name}的地方贵族蠢蠢欲动。你可以按下或点燃叛乱之火。`,
    choices: [
      { label: '镇压贵族', hint: '人口 -8%，动荡大降，军力 +20', apply: (sim, civ) => {
        civ.population *= .92
        civ.unrest = Math.max(0, civ.unrest - 40)
        civ.military += 20
        sim.event(civ, 'sword', '因神谕铁腕镇压贵族')
      } },
      { label: '放任独立', hint: '最远城市连同周边脱离，成为无主之地', apply: (sim, civ) => {
        sim.revolt(civ, true)
      } },
      { label: '迁都革新', hint: '迁都至最繁荣城市，开启黄金时代 25 年', apply: (sim, civ) => {
        const next = [...civ.cities].sort((a, b) =>
          sim.cells[b].fertility - sim.cells[a].fertility)[0]
        if (next !== undefined) {
          civ.capital = next
          sim.revision++
        }
        sim.beginAge(civ, 'golden', 25, '迁都革新，开启黄金时代')
      } }
    ]
  },
  {
    key: 'league',
    title: '联盟神谕',
    text: civ => `星象显示${civ.name}将与某国共命运。`,
    choices: [
      { label: '缔结百年同盟', hint: '与最强贸易伙伴结盟（若可）', apply: (sim, civ) => {
        const partner = sim.bestPartner(civ.id)
        if (partner && sim.unite(civ.id, partner.id)) return
        civ.prestige += 20
        sim.event(civ, 'pact', '寻盟未果，转而积蓄声望')
      } },
      { label: '撕毁旧约', hint: '解除现有同盟并获得军力', apply: (sim, civ) => {
        const t = sim.treaty(civ.id)
        if (t) {
          sim.breakTreaty(t, '神谕撕毁盟约')
          civ.military += 30
        } else {
          civ.military += 15
          sim.event(civ, 'sword', '无盟可毁，军伍自行整备')
        }
      } },
      { label: '号召和平', hint: '结束本国所有战争', apply: (sim, civ) => {
        const wars = sim.wars.filter(w => w.pair.includes(civ.id))
        if (!wars.length) {
          civ.prestige += 12
          sim.event(civ, 'pact', '四境本已无战，声望上扬')
        } else wars.forEach(w => sim.makePeace(w.pair[0], w.pair[1], '神谕强令和谈'))
      } }
    ]
  },
  {
    key: 'wonder',
    title: '奇迹神谕',
    text: civ => `工匠们说，${civ.name}已触及建造奇迹的门槛。`,
    choices: [
      { label: '倾国开建', hint: '立刻开工第一座可用奇观', apply: (sim, civ) => {
        const started = [0, 1, 2, 3, 4].some(type => sim.commission(civ.id, type))
        if (!started) {
          civ.science += 40
          sim.event(civ, 'wonder', '无奇可建，转而钻研营造之法')
        }
      } },
      { label: '截胡敌国', hint: '破坏敌国进行中的奇观进度一半', apply: (sim, civ) => {
        const foe = sim.wars.map(w => w.pair.find(i => i !== civ.id))
          .map(i => sim.building(i)).find(Boolean)
        if (foe) {
          foe.work *= .5
          sim.revision++
          sim.event(civ, 'sword', `破坏了${sim.civs[foe.owner].name}的奇观工程`)
        } else {
          civ.prestige += 10
          sim.event(civ, 'wonder', '未见敌国奇观，声名空响')
        }
      } },
      { label: '藏器待时', hint: '建造力永久感召：声望 +25，科研 +30', apply: (sim, civ) => {
        civ.prestige += 25
        civ.science += 30
        sim.event(civ, 'leaf', '因神谕韬光养晦')
      } }
    ]
  }
]

export function oracleHtml(sim, oracle) {
  const civ = sim.civs[oracle.id]
  const pack = oracles[oracle.kind]
  return `<div class="oracle" style="--c:${civ.color}">
    <p class="oracle-civ">${civ.name} · ${eras[civ.era]}</p>
    <p>${pack.text(civ)}</p>
    <div class="oracle-choices">${pack.choices.map((c, i) =>
      `<button data-oracle="${i}" class="primary">${c.label}<small>${c.hint}</small></button>`
    ).join('')}</div>
  </div>`
}
