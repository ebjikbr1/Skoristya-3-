export function crossedSpeedBoundaries({previousHead,head,length,direction,intervalsAt}){
  const travel=(head-previousHead)*direction;
  if(!Number.isFinite(travel)||travel<=0||travel>3000||![-1,1].includes(direction))return [];
  const trainLength=Math.max(0,Number(length)||0);
  const oldTail=previousHead-direction*trainLength,tail=head-direction*trainLength;
  const candidates=new Set();
  for(const position of [oldTail,tail,(oldTail+tail)/2]){
    for(const interval of intervalsAt(position)){
      candidates.add(interval.from);candidates.add(interval.to);
    }
  }
  const speedAt=position=>{
    const speeds=intervalsAt(position).filter(item=>item.from<=position&&position<item.to).map(item=>item.speed);
    return speeds.length?Math.min(...speeds):null;
  };
  return [...candidates].filter(boundary=>{
    if(!Number.isFinite(boundary)||(boundary-oldTail)*direction<=0||(boundary-tail)*direction>0)return false;
    const before=speedAt(boundary-direction*.5),after=speedAt(boundary+direction*.5);
    return before!==null&&after!==null&&after>before;
  }).sort((a,b)=>(a-b)*direction);
}

export function tailFlashBlue(elapsed){return elapsed>=0&&elapsed<1500&&Math.floor(elapsed/250)%2===0;}
