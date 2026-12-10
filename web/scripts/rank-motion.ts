/** Animate visible movements using the previous order of this page of standings. */
export function animateRanks(body: HTMLTableSectionElement, previous: readonly number[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rows = [...body.rows];
  if (!rows.length) return;
  const positions = rows.map(row => row.getBoundingClientRect().top);
  const duration = 930;
  let biggestClimb = 0;
  let climber: HTMLTableRowElement | undefined;
  for (const [index, row] of rows.entries()) {
    const old = previous.indexOf(Number(row.dataset.player));
    if (old > index && old - index > biggestClimb) {
      biggestClimb = old - index; climber = row;
    }
  }
  for (const [index, row] of rows.entries()) {
    const old = previous.indexOf(Number(row.dataset.player));
    if (old === index || old < 0 || positions[old] === undefined) continue;
    const delta = positions[old]! - positions[index]!;
    if (row === climber) {
      row.style.position = 'relative'; row.style.zIndex = '2';
      const motion = row.animate([
        {transform:'translateY(' + delta + 'px)', offset:0},
        {transform:'translateY(' + (delta + 3) + 'px) scaleY(.94)', offset:.12, easing:'cubic-bezier(.15,.72,.25,1)'},
        {transform:'translateY(-10px) rotate(-.6deg)', offset:.68, easing:'ease-in'},
        {transform:'translateY(0) scale(1.012,.91)', offset:.80},
        {transform:'translateY(-3px) scaleY(1.025)', offset:.89},
        {transform:'none', offset:1},
      ],{duration});
      motion.onfinish = () => {
        row.style.removeProperty('position'); row.style.removeProperty('z-index');
      };
      const rank = row.cells[0]!;
      for (let i = 0; i < 7; i++) {
        const spark = document.createElement('i');
        spark.setAttribute('aria-hidden', 'true'); spark.className = 'rank-spark';
        rank.append(spark);
        const angle = (i - 4) * Math.PI / 6;
        const effect = spark.animate([
          {opacity:0, transform:'scale(0)'},
          {opacity:1, offset:.18},
          {opacity:0, transform:'translate(' + Math.cos(angle)*28 + 'px,' + Math.sin(angle)*25 + 'px) scale(.35)'},
        ],{delay:duration * .77, duration:330, fill:'both'});
        effect.onfinish = () => spark.remove();
      }
    } else {
      row.animate([{transform:'translateY(' + delta + 'px)'},{transform:'none'}],{duration:730,easing:'cubic-bezier(.3,0,.16,1)'});
    }
  }
}
