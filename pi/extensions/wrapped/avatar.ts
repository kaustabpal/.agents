import type { Hero } from "./types.js";

export const W = 1008, H = 528;
const tau = Math.PI * 2;
const { sin, cos, exp } = Math;

// Supersampled filaments. Each strand follows a different section of the same
// twisted torus. Light accumulates at crossings before tone mapping.
export function renderField(hero: Hero, width = W, height = H) {
  const { spread, alignment, contrast, echo } = hero.art;
  const scale = width / W;
  const reach = spread / 100;
  const scatter = 1 - alignment / 100;
  const separation = contrast / 100;
  const turns = 2 + Math.floor(echo / 30);
  const layers = 2 + Math.floor(echo / 22);
  let seed = hero.seed;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const phase = random() * tau;
  const skew = .08 + random() * .17;
  const tilt = (random() - .5) * .38;
  const count = width * height;
  const red = new Float32Array(count), green = new Float32Array(count), blue = new Float32Array(count);
  function emit(index: number, intensity: number, r:number, g:number, b:number) {
    red[index] += intensity * r;
    green[index] += intensity * g;
    blue[index] += intensity * b;
  }
  function point(x:number, y:number, intensity:number, r:number, g:number, b:number) {
    if (x<0 || x>=width-1 || y<0 || y>=height-1) return;
    const i = Math.floor(x), j = Math.floor(y), k = j*width+i;
    const u=x-i, v=y-j;
    emit(k,(1-u)*(1-v)*intensity,r,g,b);
    emit(k+1,u*(1-v)*intensity,r,g,b);
    emit(k+width,(1-u)*v*intensity,r,g,b);
    emit(k+width+1,u*v*intensity,r,g,b);
  }

  const steps = Math.ceil(3600 * scale);
  for(let layer=0;layer<layers;layer++){
    const band = (layer/(layers-1) - .5) * (.63+echo*.005);
    const density = 54;
    for(let n=0;n<density;n++){
      const u = (n/(density-1)-.5);
      const noise = (random()-.5)*scatter;
      const f = band + u*.36 + noise*.18;
      const hue = .5 + (.23 + separation*.27)*sin(phase+layer*2.38+u*.54);
      const flare = n%13===0 ? 1.45 : .16+random()**4*.6;
      const widthShift = (random()-.5)*scatter*26;
      for(let s=0;s<steps;s++){
        const t=s*tau/steps;
        const a=turns*t+phase+f*1.75;
        const radius= .68 + (.09+.15*reach)*cos(a) + f*.18;
        const ripple=sin(t*3+f*4+phase);
        const x=radius*cos(t)+.13*sin(2*t+phase)+u*.055*ripple;
        const y=radius*sin(t)*.48+(.18+reach*.13)*sin(a)+f*.3 + skew*ripple;
        const z=cos(a+.9) + .35*sin(t*2+phase);
        const X=width*(.5+.46*x)+scale*widthShift*sin(t*6);
        const Y=height*(.5+.45*(y+x*tilt))+scale*widthShift*cos(t*5);
        const light=.42+.37*z+.11*cos(3*t+phase);
        const hot=Math.min(1,Math.max(0,hue+.22*cos(t*2+layer)));
        const r=.016+.94*hot**2;
        const g=.033+.71*(1-hot)**3+.12*Math.max(0,z-.65);
        const b=1-.7*hot**3;
        point(X,Y,flare*Math.max(.04,light),r,g,b);
        if(s%3===0){
          const dust=24*(.4+scatter)*random()**2*scale;
          point(X+cos(s)*dust,Y+sin(s)*dust,.14,r,g,b);
        }
      }
    }
  }

  // Two separable box passes create a soft optical halo without a canvas.
  function bloom(channel: Float32Array) {
    let input=channel.slice(), out=new Float32Array(count);
    for(const radius of [Math.round(scale*6),Math.round(scale*13)]){
      for(const horizontal of [true,false]){
        const stride=horizontal?1:width;
        const length=horizontal?width:height;
        for(let row=0;row<(horizontal?height:width);row++){
          const start=horizontal?row*width:row;
          let sum=0;
          for(let x=-radius;x<length;x++){
            if(x+radius<length) sum+=input[start+(x+radius)*stride];
            if(x-radius>0) sum-=input[start+(x-radius-1)*stride];
            if(x>=0) out[start+x*stride]=sum/(radius*2+1);
          }
        }
        [input,out]=[out,input];
      }
    }
    return input;
  }
  const br=bloom(red), bg=bloom(green), bb=bloom(blue);
  const pixels=new Uint32Array(count);
  const tone=(x:number)=>Math.min(255,Math.round(255*(1-exp(-x))));
  for(let i=0;i<count;i++){
    const grain=random()*.015;
    const dust=random()>.9993?random()*.65:0;
    const base=.012+grain+dust;
    const r=tone(base+red[i]*1.4+br[i]*1.5);
    const g=tone(base+.008+green[i]*1.6+bg[i]*1.5);
    const b=tone(base+.055+blue[i]*1.3+bb[i]*1.2);
    pixels[i]=(r<<16)|(g<<8)|b;
  }
  return pixels;
}
