// The brain: one lit surface. Red follows the folds outwards from the middle; `pose` says where the camera should be.
export function brain(cv, pose, still) {
  const gl = cv.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });
  let yes;
  const ready = new Promise((r) => (yes = r));
  let flat = null; // draws without WebGL2, see brain2d.js
  let left = false; // WebGL2 is missing, failed or was lost for good
  let running = false;
  let cleared = false; // a canvas is empty after it gets a new size
  const cam = { x: 0, y: 0, s: 1, r: 0, p: 0, d: 0, b: 1, k: 0, ok: false },
    l = { x: -0.5, y: -0.6, tx: -0.5, ty: -0.6 },
    U = {};
  let wave = -1,
    last = 0,
    n = 0,
    dpr = 1,
    grow = 0;
  const FS = `#version 300 es
precision highp float;uniform sampler2D T;uniform vec2 R,C,L;uniform float S,A,P,t,D,W,B,K,G,V,E,X,Z;out vec4 o;
const vec2 Q=vec2(1488.,1808.);
float g(vec2 u,vec2 q){return texture(T,(clamp(u,vec2(.002),vec2(.998))+q)*.5).r;}
float h1(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float box(vec2 p,vec2 c,vec2 s,float e){vec2 d=smoothstep(s+e,s-e,abs(p-c));return d.x*d.y;}
void main(){vec2 px=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y),b=(px-C)/S;
 if(X>.001){vec2 q=px-R*.5;float an=atan(q.y,q.x);b-=q/S*X*(.30*vn(vec2(an*22.,3.))+.22*vn(vec2(an*85.,9.)));} // the burst: speed lines from the middle
 float c=cos(A),s=sin(A);vec2 v=vec2(c*b.x+s*b.y,-s*b.x+c*b.y);
 vec2 u=vec2(v.x*Q.y/Q.x,v.y)+.5;vec3 bg=vec3(.00098,.00098,.0011),col=bg;
 if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){
  vec2 n2=(vec2(g(u,vec2(0)),g(u,vec2(1,0)))-.5)*2.;
  float near=smoothstep(1500.,3200.,S);if(near>0.){vec2 w=v*95.;float e=.35,q=vn(w);n2+=vec2(q-vn(w+vec2(e,0)),q-vn(w+vec2(0,e)))*.13*near;w=v*260.;q=vn(w);n2+=vec2(q-vn(w+vec2(e,0)),q-vn(w+vec2(0,e)))*.07*near;} // skin, only up close
  n2=vec2(c*n2.x-s*n2.y,s*n2.x+c*n2.y);n2*=min(1.,.995/max(length(n2),.001));float nz=sqrt(max(0.,1.-dot(n2,n2)));vec3 n=vec3(n2,nz);
  vec2 ed=smoothstep(vec2(.004),vec2(.014),min(u,1.-u));float a=g(u,vec2(0,1))*ed.x*ed.y,F=0.;for(int i=0;i<8;i++){float q=float(i)*.7854+.3,z=i%2==0?.0022:.0045;F+=g(u+vec2(cos(q),sin(q)*.823)*z,vec2(1,1));}F*=.125;
  vec3 k=normalize(vec3(L,.72));float df=max(dot(n,k),0.),wr=max(dot(n,k)*.6+.4,0.);
  vec3 r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);vec2 e2=r.xy/(1.+max(r.z,-.6));              // what the wet surface reflects: a softbox and a strip light
  vec2 er=vec2(.86*e2.x+.5*e2.y,-.5*e2.x+.86*e2.y);float sb=box(er,vec2(L.x*.86+L.y*.5,-L.x*.5+L.y*.86)*.62,vec2(.34,.13),.10),st=box(e2,vec2(.60,.32),vec2(.06,.40),.07),fr=.45+.55*pow(1.-nz,2.),sh=pow(max(dot(n,normalize(k+vec3(0,0,1))),0.),16.);
  float occ=pow(a,1.25);
  vec3 dk=vec3(.036,.036,.041)*(df*df*1.75+.05)+vec3(.95,.96,1.)*(sb*.115+sh*.035+st*.05)*fr*1.5;
  vec3 rd=mix(vec3(.20,.0,.008),vec3(.98,.036,.020),smoothstep(.05,.92,df))*(.16+df*1.0)+vec3(1.,.60,.52)*(sb*.27+sh*.13+st*.09)*fr*1.35;
  float on=smoothstep(P+.004,P-.026,F)*step(.0005,P),edge=exp(-pow((F-P+.012)/.014,2.))*step(.002,P)*step(P,.985);
  rd*=1.+V*.55*(.35+.65*a);on=max(on,X);float sig=pow(.5+.5*sin(F*46.-t*(1.5+K*5.)),14.)*on*max(D,K);
  rd+=vec3(1.,.20,.12)*(sig*(.18+K*.35)+edge*.38*max(D,.35))*a;rd+=vec3(1.,.38,.28)*exp(-pow((F-W)/.07,2.))*.8*on;
  float re=smoothstep(G+.02,G-.18,length(v)*1.5);                                     // first light on opening
  vec3 lit=vec3(1.,.055,.028)*pow(1.-nz,2.1)*E*(.18+.82*a)*(.16+1.5*max(dot(n2/max(length(n2),.001),vec2(.62,.78)),0.));                        // red light from behind
  float gz=F-Z,cr=1.-smoothstep(.12,.75,a);lit+=(vec3(1.,.07,.03)*exp(-gz*gz/.0011)*(1.7*cr+.20)+vec3(1.,.55,.38)*exp(-gz*gz/.00009)*cr*1.3)*step(0.,Z)*step(.02,F); // the current, deep in the grooves
  col=(mix(dk,rd,on)*occ*B+lit)*re+bg*(1.-a*re);}
 vec2 m2=(px-R*vec2(.5,.49))/(R*vec2(.52,.40));col*=1.-.50*D*exp(-dot(m2,m2)*1.1);float yb=px.y/R.y;col*=1.-D*(.80*smoothstep(.80,.97,yb)+.72*smoothstep(.15,.0,yb));
 col=pow(col,vec3(1./2.2));col+=(fract(sin(dot(px,vec2(12.9898,78.233)))*43758.5)-.5)/255.;o=vec4(col,1);}`;
  function init(img) {
    const P = gl.createProgram(),
      sh = (t, s) => {
        const o = gl.createShader(t);
        gl.shaderSource(o, s);
        gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o));
        gl.attachShader(P, o);
      };
    sh(
      gl.VERTEX_SHADER,
      '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(p,0,1);}',
    );
    sh(gl.FRAGMENT_SHADER, FS);
    gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(P));
    gl.useProgram(P);
    for (const k of 'TRCLSAPtDWBKGVEXZ') U[k] = gl.getUniformLocation(P, k);
    const T2 = gl.TEXTURE_2D;
    gl.bindTexture(T2, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(T2, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(T2);
    gl.texParameteri(T2, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T2, w, gl.CLAMP_TO_EDGE);
  }
  // a slow computer gets a smaller picture, never a slow page
  let q = 1,
    slow = 0,
    best = 0;
  const size = () => {
    dpr = Math.min(1.5, devicePixelRatio || 1) * q;
    cv.width = Math.round(innerWidth * dpr);
    cv.height = Math.round(innerHeight * dpr);
    cleared = true;
  };
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = now - last,
      dt = Math.min(0.05, raw / 1000),
      g = pose(now / 1000);
    let mv = 0;
    for (const k of ['x', 'y', 's', 'r', 'p', 'd', 'b', 'k']) {
      const v = g[k] ?? (k === 'b' ? 1 : 0),
        e =
          cam.ok && !still.matches && !g.hard
            ? 1 - Math.exp(-dt * (k === 'p' ? (v < cam.p ? 5 : 3.2) : 3.6))
            : 1,
        d = (v - cam[k]) * e;
      cam[k] += d;
      mv += Math.abs(d) / (k === 's' || k === 'x' || k === 'y' ? 900 : 1);
    }
    cam.ok = true;
    l.x += (l.tx - l.x) * dt * 4;
    l.y += (l.ty - l.y) * dt * 4;
    mv += Math.abs(l.tx - l.x) * 0.01;
    if (wave > -1) {
      wave += dt * 0.55;
      if (wave > 1.5) wave = -1;
      mv = 1;
    }
    if (g.hard) grow = 1.5;
    if (grow < 1.5) {
      grow = still.matches ? 1.5 : grow + dt * 0.8;
      mv = 1;
    }
    if (g.off || g.v > 0.01 || g.hard || g.burst > 0) mv = 1;
    if (mv < 2e-5 && ++n % 2) return;
    last = now;
    if (document.visibilityState === 'visible' && raw < 400 && q > 0.5) {
      if (!left) slow = raw > 34 && mv > 2e-5 ? slow + 1 : Math.max(0, slow - 0.5);
      // without WebGL2 a computer is often slow, so this notices sooner. The drop is short and doesn't count.
      else if (!g.burst) slow = raw > 34 && mv > 2e-5 ? slow + (raw > 70 ? 6 : 2) : Math.max(0, slow - 1);
      if (slow > 24) {
        q *= 0.8;
        slow = 0;
        size();
      }
    }
    const y = cam.y - (g.off || 0);
    if (left) {
      flat?.({
        x: cam.x * dpr + l.x * 14 * dpr,
        y: y * dpr + l.y * 10 * dpr,
        s: cam.s * dpr,
        lx: l.x,
        ly: l.y,
        r: cam.r,
        p: cam.p * 1.04,
        d: cam.d,
        b: cam.b,
        k: cam.k,
        t: still.matches ? 0 : (now / 1000) % 1000,
        v: still.matches ? 0 : g.v || 0,
        e: g.e || 0,
        z: g.z ?? -9,
        burst: g.burst || 0,
        wave: wave < 0 ? -9 : wave,
        grow,
        slow: q < 1,
        cleared,
      });
      if (flat) cleared = false;
      return;
    }
    if (y + cam.s * 0.55 < 0) {
      gl.clearColor(0.043, 0.043, 0.047, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.R, cv.width, cv.height);
    gl.uniform2f(U.C, cam.x * dpr + l.x * 14 * dpr, y * dpr + l.y * 10 * dpr);
    gl.uniform2f(U.L, l.x, l.y);
    gl.uniform1f(U.S, cam.s * dpr * (1 + (still.matches ? 0 : g.v || 0) * 0.012));
    gl.uniform1f(U.A, cam.r);
    gl.uniform1f(U.P, cam.p * 1.04);
    gl.uniform1f(U.t, still.matches ? 0 : (now / 1000) % 1000);
    gl.uniform1f(U.D, cam.d);
    gl.uniform1f(U.W, wave < 0 ? -9 : wave);
    gl.uniform1f(U.B, cam.b);
    gl.uniform1f(U.K, cam.k);
    gl.uniform1f(U.G, grow);
    gl.uniform1f(U.E, g.e || 0);
    gl.uniform1f(U.X, g.burst || 0);
    gl.uniform1f(U.Z, g.z ?? -9);
    gl.uniform1f(U.V, still.matches ? 0 : g.v || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const im = new Image();
  const start = () => {
    size();
    if (!running) requestAnimationFrame(frame);
    running = true;
    cv.classList.add('on');
    yes(true);
  };
  // A canvas that has had WebGL can't be used for anything else, so the other way gets a new one.
  async function withoutWebGL() {
    if (left) return;
    left = true;
    try {
      const next = cv.cloneNode();
      const { flatBrain } = await import('./brain2d.js');
      flat = await flatBrain(next);
      cv.replaceWith(next);
      cv = next;
      void cv.offsetWidth; // so it fades in
      start();
    } catch (e) {
      console.warn('The brain can’t be drawn here:', e.message);
      yes(false);
    }
  }
  if (gl) {
    im.onload = () => {
      try {
        init(im);
        start();
      } catch (e) {
        console.warn(e);
        withoutWebGL();
      }
    };
    im.onerror = withoutWebGL;
    im.src = 'assets/brain.webp';
    // The graphics chip can be taken away, for example when a computer wakes up. Usually it comes back.
    let waiting;
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      let seconds = 0;
      clearInterval(waiting);
      waiting = setInterval(() => {
        if (document.visibilityState !== 'visible' || ++seconds < 2) return;
        clearInterval(waiting);
        withoutWebGL();
      }, 1000);
    });
    cv.addEventListener('webglcontextrestored', () => {
      clearInterval(waiting);
      if (left) return;
      try {
        init(im);
      } catch (e) {
        console.warn(e);
        withoutWebGL();
      }
    });
  } else withoutWebGL();
  addEventListener('resize', () => {
    size();
    cam.ok = false;
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      l.tx = -0.2 + (e.clientX / innerWidth - 0.5) * 1.3;
      l.ty = -0.35 + (e.clientY / innerHeight - 0.5) * 1.1;
    }
  });
  return {
    ready,
    flash() {
      wave = 0;
    },
  };
}
