// Who gets the top of the screen. The fight bars, the challenge prompt, the match banner,
// the save callout and the Jumbotron inset all want the top centre; these rules keep
// each one readable (fixes from the fights playtest). Plain functions, so tests can run them.

// The lowest top that clears every banner starting within `reach` pixels below `base`.
// rects: the bounding boxes ({top,bottom,height}) of the banners that are showing.
export function belowBanners(base,rects,{reach=140,gap=30}={}){
  let top=base;
  for(const r of rects)if(r&&r.height>0&&r.top<base+reach)top=Math.max(top,Math.round(r.bottom+gap));
  return top;
}
// The Jumbotron inset steps aside while you're in a fight or a challenge is waiting on
// an answer: the fight bars and the challenge sit where the inset goes, and pushed lower
// the inset would cover the fight itself. The big screen in the arena keeps playing.
// fight: what fightPrompt() says about you (null, offer, incoming, outgoing or fighting).
export function insetAllowed({drawing=false,fanView=false,tv=false,phase=null,fight=null}={}){
  if(drawing||fanView&&!tv||phase==='goal')return false;
  return !fight||fight.kind==='offer';
}
// The quick-keys bar during a fight: the fight buttons in place of the skating ones.
// key(action) gives the name of the key bound to that action.
export function fightKeys(key){
  return [[key('shoot'),'Jab'],['Hold '+key('check'),'Haymaker'],[key('deke'),'Dodge'],[key('pass'),'Grab'],['A D','Circle']];
}
// The faceoff banner's top line: your own draw tells you which key, a teammate's says who.
export function drawKicker({yours,reacted,touch,pad,shootKey,teammate}){
  if(!yours)return 'FACEOFF  /  '+(teammate?teammate+' TAKES THE DRAW':'TEAMMATE ON THE DRAW');
  if(reacted)return 'FACEOFF';
  return touch?'FACEOFF  /  TAP SHOOT':pad?'FACEOFF  /  SHOOT OR INTERACT':'FACEOFF  /  '+shootKey+' OR SPACE';
}
