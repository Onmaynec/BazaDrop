// Original synthesized mechanical sound, no recorded game audio.
let context:AudioContext|undefined;
let noise:AudioBuffer|undefined;
export function readCaseSound(){
 try{return localStorage.getItem('bd-case-sound')!=='off'}catch{return true}
}
export function saveCaseSound(enabled:boolean){try{localStorage.setItem('bd-case-sound',enabled?'on':'off')}catch{}}
export function unlockCaseAudio(){
 try{
  if(!context){context=new AudioContext();noise=context.createBuffer(1,Math.ceil(context.sampleRate*.045),context.sampleRate);const data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.exp(-i/data.length*7)}
  if(context.state==='suspended')void context.resume().catch(()=>{});
 }catch{/* Sound is optional. */}
}
export function soundAllowed(enabled:boolean,animate:boolean,reduced:boolean,paused:boolean,hidden:boolean){return enabled&&animate&&!reduced&&!paused&&!hidden}
export function mechanicalTick(latch=false){
 if(!context||context.state!=='running'||!noise||document.hidden)return;
 try{
  const c=context,t=c.currentTime,duration=latch?.065:.025;
  const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain(),osc=c.createOscillator(),tone=c.createGain();
  source.buffer=noise;filter.type='bandpass';filter.frequency.value=latch?1500:2800;filter.Q.value=1.8;
  gain.gain.setValueAtTime(latch?.12:.075,t);gain.gain.exponentialRampToValueAtTime(.001,t+duration);
  source.connect(filter).connect(gain).connect(c.destination);source.start(t);source.stop(t+duration);
  osc.type='triangle';osc.frequency.setValueAtTime(latch?560:1250,t);osc.frequency.exponentialRampToValueAtTime(latch?210:740,t+duration);
  tone.gain.setValueAtTime(latch?.045:.022,t);tone.gain.exponentialRampToValueAtTime(.001,t+duration);
  osc.connect(tone).connect(c.destination);osc.start(t);osc.stop(t+duration);
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect()};osc.onended=()=>{osc.disconnect();tone.disconnect()};
 }catch{/* Never interfere with the result. */}
}
