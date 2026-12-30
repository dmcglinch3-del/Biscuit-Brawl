import {add,sub,mul,forward,right,clamp,angleDelta} from './geometry.js';
import {constrainPoint} from './rink.js';
// The view follows the skater's position. Mouse / right stick own its heading.
export const REVERSE_START=2.6,REVERSE_FULL=6.2;
export function updateCamera(state,player,pitch=0,dt=1/60){
  const step=clamp(dt,0,.1);
  if(!Number.isFinite(state.lookYaw))state.lookYaw=player.yaw;
  if(!Number.isFinite(state.yaw))state.yaw=state.lookYaw;
  state.yaw+=angleDelta(state.yaw,state.lookYaw)*(1-Math.exp(-step*15));
  state.focusPitch=Number.isFinite(state.focusPitch)?state.focusPitch:pitch;
  state.focusPitch+=(pitch-state.focusPitch)*(1-Math.exp(-step*12));
  const f=forward(state.yaw),r=right(state.yaw);
  const speed=Math.hypot(player.vel[0],player.vel[2]);
  const target=add(player.pos,mul(player.vel,.055));
  if(!state.focus)state.focus=[...target];
  state.focus=add(state.focus,mul(sub(target,state.focus),1-Math.exp(-step*18)));
  // Widen the visible lane behind the skater without rotating the control axes.
  const backwards=-(player.vel[0]*f[0]+player.vel[2]*f[2]);
  // Only real backward skating lifts the view. A tap of S, a bump or a bounce
  // off the boards used to throw the camera up toward the stands.
  const desired=clamp((backwards-REVERSE_START)/(REVERSE_FULL-REVERSE_START),0,1);
  state.reverse=(state.reverse||0)+(desired-(state.reverse||0))*(1-Math.exp(-step*(desired>state.reverse?2.6:4)));
  const lift=state.reverse;
  // Juggling or carrying the puck up on the blade: slide the view out to the stick side so the
  // skater's body doesn't hide the puck (with a left-handed stick it sat right behind them).
  const handling=player.trick?.kind==='juggle'||player.trick?.kind==='cradle';
  state.trickView=(state.trickView||0)+((handling?1:0)-(state.trickView||0))*(1-Math.exp(-step*5));
  const stickSide=player.stickSide??player.side??1;
  const sideOffset=1.05+((stickSide<0?-1.3:1.05)-1.05)*state.trickView;
  const follow=5.6+clamp(speed/13,0,1)*.35+2.6*lift;
  const eye=add(state.focus,add(mul(f,-follow),add(mul(r,sideOffset),[0,3.5+3.4*lift+state.focusPitch*.4,0])));
  const dummy=[0,0,0];constrainPoint(eye,dummy,.55,0);
  // Raise the view near a board instead of snapping the camera through glass.
  const distance=Math.hypot(eye[0]-player.pos[0],eye[2]-player.pos[2]);
  eye[1]+=Math.max(0,3-distance)*.23;
  const depth=(state.focus[0]-eye[0])*f[0]+(state.focus[2]-eye[2])*f[2];
  const ahead=Math.max(3.3-4.65*lift,2.4-depth);
  const at=add(state.focus,add(mul(f,ahead),add(mul(r,.3),[0,(1.13+state.focusPitch*4)*(1-lift),0])));
  return {eye,at,yaw:state.yaw};
}

