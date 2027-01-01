// 纸条裂开、露出机芯、分块离场、留下文字。合上时倒着来一遍。
// 每个零件只有一条动画，从头到尾共用同一条时间线（毫秒，从点击算起）。
// 到位后停住，下一拍从停住的位置继续，所以不要把某一拍拆成单独的动画。

export const OPEN = { light: 45, shift: [60, 135], part: [180, 265], core: [310, 395], leave: [460, 580], stagger: 20, fade: [620, 740], total: 740 };
export const CLOSE = { arrive: [30, 160], stagger: 20, core: [250, 335], part: [380, 465], shift: [510, 585], settle: 650, total: 650 };

const SNAP = 'cubic-bezier(0.20, 0.75, 0.30, 1)'; // 短位移：先快后收
const EXIT = 'cubic-bezier(0.35, 0.25, 0.60, 1)'; // 整页飞出：不能太快收住，否则像直接消失

// 机芯五块：左边缘和宽度（%）、咬合线高低（px）、颜色、向两侧让开（页宽 %）、上下让开（px）、离场组（0 外 1 中 2 内）
const TEETH = [
  { left: 0, width: 17, edge: -12, tone: 'var(--tone-1)', side: -2.8, rise: 16, group: 0 },
  { left: 17, width: 24, edge: 14, tone: 'var(--tone-2)', side: -1.8, rise: 24, group: 1 },
  { left: 41, width: 13, edge: -26, tone: 'var(--tone-3)', side: 0, rise: 32, group: 2 },
  { left: 54, width: 29, edge: 8, tone: 'var(--tone-4)', side: 1.8, rise: 20, group: 1 },
  { left: 83, width: 17, edge: -16, tone: 'var(--tone-5)', side: 2.8, rise: 14, group: 0 }
];
const PART = 50; // 上下拉开的距离
const GAP = 7;   // 亮线所在的缝

const move = (x, y) => `translate(${x}px, ${y}px)`;
// [毫秒, 样式, 到下一帧用的曲线]
const frames = (total, steps) => steps.map(([time, style, easing = 'linear']) => ({ offset: Math.min(1, time / total), easing, ...style }));

export function createBreech({ papers, stack, machine, glow }) {
  let running = null;

  function buildBlocks(seam) {
    machine.replaceChildren();
    return TEETH.flatMap(tooth => [-1, 1].map(sign => {
      const element = document.createElement('div');
      element.className = `block ${sign < 0 ? 'up' : 'down'}`;
      element.style.cssText = `left:${tooth.left}%;width:${tooth.width}%;--tone:${tooth.tone};${sign < 0 ? `bottom:${innerHeight - seam - tooth.edge}px` : `top:${seam + tooth.edge}px`}`;
      element.append(document.createElement('i'), document.createElement('u'));
      machine.append(element);
      return { ...tooth, element, sign };
    }));
  }

  // 只动屏幕里看得见的纸条；文章再多也一样快
  function pickRows(cut) {
    const all = [...stack.querySelectorAll(':scope > .row:not(.gone)')];
    const at = all.indexOf(cut);
    return all.map((element, index) => {
      const up = index <= at;
      const near = up ? at - index : index - at - 1;
      const rect = element.getBoundingClientRect();
      return {
        element, sign: up ? -1 : 1, rect,
        from: new DOMMatrix(getComputedStyle(element).transform).m42,
        shift: (index % 2 ? 1 : -1) * Math.max(3.2 - near * 0.7, 0.9) * innerWidth / 100
      };
    }).filter(({ rect }) => rect.bottom > -200 && rect.top < innerHeight + 200);
  }

  async function play(build, cut) {
    stop();
    const light = cut.querySelector('.light');
    const rows = pickRows(cut);
    const seam = cut.getBoundingClientRect().bottom - (rows.find(row => row.element === cut)?.from ?? 0);
    stack.classList.add('still');
    machine.hidden = false;
    glow.style.top = `${seam - 28}px`;
    const blocks = buildBlocks(seam);
    const animations = build({ rows, blocks, light, far: innerHeight + 120 });
    const run = running = { animations };
    await Promise.allSettled(animations.map(animation => animation.finished));
    if (running !== run) return false;
    stop();
    return true;
  }

  function stop() {
    const run = running;
    running = null;
    run?.animations.forEach(animation => animation.cancel());
    machine.hidden = true;
    machine.replaceChildren();
    stack.classList.remove('still');
  }

  const animate = (element, total, steps) => element.animate(frames(total, steps), { duration: total, fill: 'both' });

  const open = cut => play(({ rows, blocks, light, far }) => {
    const T = OPEN, end = T.total;
    return [
      ...rows.map(({ element, sign, from, shift }) => {
        const gap = sign < 0 ? 0 : GAP;
        return animate(element, end, [
          [0, { transform: move(0, from) }], [T.light, { transform: move(0, gap) }],
          [T.shift[0], { transform: move(0, gap) }, SNAP], [T.shift[1], { transform: move(shift, gap) }],
          [T.part[0], { transform: move(shift, gap) }, SNAP], [T.part[1], { transform: move(shift, sign * PART) }],
          [T.leave[0], { transform: move(shift, sign * PART) }, EXIT], [T.leave[1], { transform: move(shift, sign * far) }],
          [end, { transform: move(shift, sign * far) }]
        ]);
      }),
      ...blocks.map(({ element, sign, side, rise, group }) => {
        const x = side * innerWidth / 100, late = group * T.stagger;
        return animate(element, end, [
          [0, { transform: move(0, 0) }], [T.core[0], { transform: move(0, 0) }, SNAP],
          [T.core[1], { transform: move(x, sign * rise) }], [T.leave[0] + late, { transform: move(x, sign * rise) }, EXIT],
          [T.leave[1] + late, { transform: move(x, sign * far) }], [end, { transform: move(x, sign * far) }]
        ]);
      }),
      animate(light, end, [
        [0, { clipPath: 'inset(0 34% 0 66%)', opacity: 1 }], [T.light, { clipPath: 'inset(0 0 0 0)', opacity: 1 }],
        [T.part[0], { clipPath: 'inset(0 0 0 0)', opacity: 1 }], [T.part[0], { clipPath: 'inset(0 0 0 0)', opacity: 0 }], [end, { clipPath: 'inset(0 0 0 0)', opacity: 0 }]
      ]),
      animate(glow, end, [[0, { opacity: 0 }], [T.core[0], { opacity: 0 }], [T.core[0], { opacity: 1 }], [T.fade[0], { opacity: 1 }], [T.fade[1], { opacity: 0 }]])
    ];
  }, cut);

  const close = cut => play(({ rows, blocks, light, far }) => {
    const T = CLOSE, end = T.total, last = T.stagger * 2;
    return [
      ...rows.map(({ element, sign, shift }) => {
        const gap = sign < 0 ? 0 : GAP;
        return animate(element, end, [
          [0, { transform: move(shift, sign * far) }], [T.arrive[0] + last, { transform: move(shift, sign * far) }, SNAP],
          [T.arrive[1] + last, { transform: move(shift, sign * PART) }], [T.part[0], { transform: move(shift, sign * PART) }, SNAP],
          [T.part[1], { transform: move(shift, gap) }], [T.shift[0], { transform: move(shift, gap) }, SNAP],
          [T.shift[1], { transform: move(0, gap) }, SNAP], [T.settle, { transform: move(0, 0) }]
        ]);
      }),
      ...blocks.map(({ element, sign, side, rise, group }) => {
        const x = side * innerWidth / 100, late = last - group * T.stagger;
        return animate(element, end, [
          [0, { transform: move(x, sign * far) }], [T.arrive[0] + late, { transform: move(x, sign * far) }, SNAP],
          [T.arrive[1] + late, { transform: move(x, sign * rise) }], [T.core[0], { transform: move(x, sign * rise) }, SNAP],
          [T.core[1], { transform: move(0, 0) }], [end, { transform: move(0, 0) }]
        ]);
      }),
      animate(light, end, [
        [0, { clipPath: 'inset(0 0 0 0)', opacity: 0 }], [T.part[1], { clipPath: 'inset(0 0 0 0)', opacity: 0 }], [T.part[1], { clipPath: 'inset(0 0 0 0)', opacity: 1 }],
        [T.shift[1], { clipPath: 'inset(0 0 0 0)', opacity: 1 }], [T.settle, { clipPath: 'inset(0 34% 0 66%)', opacity: 1 }]
      ])
    ];
  }, cut);

  return { open, close, stop };
}
