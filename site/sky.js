// The sky follows the eye, but its directions stay fixed as the player turns.
// Work in display colours here so the horizon matches the fog exactly.
import * as T from './vendor/three.js';

export function titanSky() {
  const material = new T.MeshBasicMaterial({side:T.BackSide, depthWrite:false, fog:false});
  material.userData.bearing = {value:.36};
  material.userData.light = {value:1};
  material.onBeforeCompile = shader => Object.assign(shader, {
    uniforms: { ...shader.uniforms, bearing: material.userData.bearing, light: material.userData.light },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform float bearing, light;
      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      vec3 saturn(vec2 p, vec3 sky, float mist) {
        // Orthographic projection in planet radii, with a tilted equatorial plane.
        p = mat2(.948,-.318,.318,.948) * p;
        float opening = .215;
        float d = length(p), r = length(p/vec2(1.,opening));
        float edge = max(fwidth(d),.002);
        vec3 col = sky;
        if (d < 1.02) {
          vec3 n = vec3(p, sqrt(max(0.,1.-d*d)));
          float lat = n.y * .977 + n.z * opening;
          float bands = .08*sin(lat*15.)+.04*cos(37.*lat)+.022*sin(91.*lat);
          float light = smoothstep(-.6,.9,dot(n,normalize(vec3(.86,.48,.12))));
          vec3 gas = mix(vec3(.51,.245,.20),vec3(1.12,.90,.61),light+bands);
          gas += .12*pow(1.-n.z,2.);
          gas *= 1.-.14*smoothstep(-.48,-.44,lat)*(1.-smoothstep(-.29,-.27,lat));
          col = mix(col,gas,1.-smoothstep(1.-edge,1.+edge,d));
        }
        if (r > 1.12 && r < 2.32 && (p.y < 0. || d > 1.)) {
          float lines = .055*cos(r*143.)+.04*sin(r*74.);
          float rings = smoothstep(1.12,1.48,r)*.85+.1+lines;
          rings *= (1.-.86*smoothstep(1.86,1.875,r)) + .57*smoothstep(1.96,1.98,r);
          rings *= 1.-smoothstep(2.25,2.31,r);
          vec3 dust = mix(vec3(.64,.37,.23),vec3(1.09,.93,.73),smoothstep(-1.9,-.72,p.x));
          col = mix(col,dust,rings);
        }
        return mix(sky, col, .78 - mist*.38);
      }
      void main() {
        vec3 dir = normalize(direction);
        float h = max(0.,dir.y);
        vec3 sky = mix(vec3(1.,.755,.446),vec3(.90,.408,.196),smoothstep(.015,.32,h));
        sky = mix(sky,vec3(.177,.139,.255),smoothstep(.12,.68,h));
        vec2 wind = vec2(dir.x*3.8+dir.z*1.8,h*24.);
        float mist = .55*noise2(wind)+.29*noise2(wind*2.7)+.16*noise2(wind*7.);
        sky += (mist-.45)*vec3(.18,.14,.1);
        vec3 pole = vec3(-sin(bearing),0.,-cos(bearing));
        vec3 right = vec3(cos(bearing),0.,-sin(bearing));
        vec3 up = vec3(0.,1.,0.);
        float elev = .197;
        vec3 axis = pole*cos(elev)+up*sin(elev);
        vec2 p = vec2(dot(dir,right),dot(dir,up*cos(elev)-pole*sin(elev)))/.102;
        if (dot(dir,axis)>.94) sky = saturn(p,sky,mist);
        float sun = length(dir-normalize(vec3(.14,.13,-1.)));
        sky += vec3(1.,.78,.48)*(.24*exp(-sun*4.)+.34*exp(-sun*18.)+.48*(1.-smoothstep(.018,.022,sun)));
        sky = mix(vec3(1.,.755,.446),sky,smoothstep(0.,.08,h));
        gl_FragColor = vec4(sky*light+(hash(gl_FragCoord.xy)-.5)/255.,1.);
      }`
  });
  const sky = new T.Mesh(new T.SphereGeometry(240,64,36),material);
  sky.renderOrder = -10;
  return sky;
}

// Three concentric ridgelines beyond the playable area, softened by dust.
export function ridges() {
  const terrain = new T.Group();
  for (let j = 0; j < 3; j++) {
    const geo = new T.PlaneGeometry(1,1,420,12), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i)*Math.PI*2, f = pos.getY(i)+.5;
      const ripple = (k) => Math.sin(a*k+2*j+2*f)*Math.cos(a*(k+4)-f);
      const r = 57+j*25+f*26+3*ripple(21);
      const peak = 10+j*3+5*ripple(7)+3*ripple(15)+1.7*ripple(58)+.9*ripple(117);
      pos.setXYZ(i, r*Math.cos(a),-4+f*peak,r*Math.sin(a));
    }
    geo.computeVertexNormals();
    terrain.add(new T.Mesh(geo,new T.MeshLambertMaterial({color:0x8c4940, side:T.DoubleSide, flatShading:true})));
  }
  return terrain;
}
