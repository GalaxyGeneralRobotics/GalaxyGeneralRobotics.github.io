// GLSL for the whole page: one surface shader, one shadow pass, one ribbon shader.
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2DShadow;
layout(std140) uniform Parts { mat4 part[64]; };
layout(std140) uniform Mats { vec4 mats[128]; };
uniform mat4 VP, SP; uniform vec3 eye, body; uniform float time;
uniform vec4 cloth[4];          // per curtain: fixed x, hand x, ring x, hand y | hand z, grip, seam, -
uniform vec4 hold, hand;        // shirt: where it was picked up, where the hand is (w: lifted, how far)
const vec3 VIOLET = vec3(.337,.279,.823), AMBER = vec3(.83,.386,.107);
`;

// Vertices are stored per rigid part; cloth is shaped here, on the GPU.
const VERTEX = HEAD + `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec2 aT; layout(location=3) in vec2 aL;
out vec3 P, N; out vec2 T, L; out float ao; flat out int mat;
vec3 curtain(vec2 p, int i, out float shade) {
  vec4 A = cloth[i*2], B = cloth[i*2+1]; float a = p.x, h = p.y, z = 2.27 - 2.25*h, W = abs(B.z - A.x), dir = sign(B.z - A.x), n = floor(W/.105 + .5);
  float near = exp(-pow((z - B.x)/.5, 2.)), slack = (1. - B.y)*.05*h*step(.05, abs(A.z - B.z)), e = A.z + B.y*(A.y - A.z)*near - dir*slack;
  float w = abs(e - A.x), c = w/n, l = W/n*1.55, amp = min(.085, .4*sqrt(max(0., l*l - c*c)))*(.62 + .38*h);
  float ph = a*n*6.2832 + sin(a*9. + h*2.2 + A.x)*.75 + .4*sin(a*23. + A.x*3.), sn = sin(ph), pull = B.y*near*exp(-pow((1. - a)*w/.24, 2.));
  float y = 2.83 - amp*sn*(.8 + .2*sin(a*17. + 1.)) + .012*sin(a*5. + h*4.);
  shade = (.55 + .45*(sn*.5 + .5))*(.86 + .14*(1. - h));
  return vec3(A.x + (e - A.x)*a + dir*.012*sin(ph*2.)*(c < l*.7 ? 1. : .3), y + (A.w + .015 - amp*sn*.25 - y)*pull, z);
}
vec3 shirt(vec3 p) {
  vec2 d = p.xy - hold.xy + vec2(.05, 0.); float r = length(d); vec3 q = p + (hand.xyz - hold.xyz)*exp(-pow(r/.09, 2.)); q.z = max(q.z, p.z);
  return mix(p, mix(q, hand.xyz + vec3(d*.34 + .02*sin(p.yx*vec2(60., 50.)), -.03 - r*1.05), hand.w), hold.w);
}
void main() {
  int id = int(aP.w); vec3 p = aP.xyz/6000.; P = p; N = aN.xyz; ao = 1.; mat = int(aN.w); T = aT/3000.; L = aL;
  if (id >= 8 && id < 10) {
    float q; P = curtain(p.xy, id - 8, ao); vec2 e = vec2(.002, 0.);
    N = cross(curtain(p.xy + e.yx, id - 8, q) - P, curtain(p.xy + e, id - 8, q) - P) * (id == 8 ? 1. : -1.);
  } else if (id == 7) {
    vec3 a = normalize(cross(N, vec3(.3, 1., .1)))*.01, b = normalize(cross(N, a))*.01; P = shirt(p); N = cross(shirt(p + a) - P, shirt(p + b) - P);
  } else if (id > 0) { P = (part[id]*vec4(p, 1.)).xyz; N = mat3(part[id])*N; }
  gl_Position = VP*vec4(P, 1.);
}`;

// SPLIT adds the divider between planner and robot; it needs `discard`, which costs hidden-surface removal, so other views go without.
const surface = (split) => HEAD + (split ? '#define SPLIT\n' : '') + `
in vec3 P, N; in vec2 T, L; in float ao; flat in int mat; out vec4 O;
uniform sampler2DArray tex; uniform sampler2D floorT, light, mirror; uniform sampler2DShadow shadow;
uniform vec2 res, fade, anchor; uniform float wipe, gloss, odd;
// what a reflected ray sees: warm floor, pale ceiling, a soft box above the robot and the window as far as the curtains are open
vec3 studio(vec3 r, float rough) {
  vec3 c = mix(vec3(.2,.13,.09), vec3(.5,.48,.47), smoothstep(-.35, .5, r.z));
  float s = .04 + rough*.9;
  if (r.y > .01) { vec3 h = P + r*((2.86 - P.y)/r.y); c += vec3(2.5,2.75,3.)*smoothstep(-s, s, h.x - cloth[0].z)*smoothstep(-s, s, cloth[2].z - h.x)*smoothstep(-s, s, h.z - .1)*smoothstep(-s, s, 2.25 - h.z); }
  if (r.z > .01) { vec2 h = abs(P.xy + r.xy*((2.7 - P.z)/r.z) - body.xy - vec2(-.3,-.5)); c += vec3(2.6,2.4,2.15)*smoothstep(s, -s, h.x - .75)*smoothstep(s, -s, h.y - .35); }
  return c;
}
float lit() {
  vec4 q = SP*vec4(P + normalize(N)*.012, 1.); vec3 s = q.xyz*.5 + .5; if (any(greaterThan(abs(q.xyz), vec3(1.)))) return 1.;
  float a = 0., g = 6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
  for (int i = 0; i < 5; i++) { float t = float(i)*2.4 + g; a += texture(shadow, vec3(s.xy + vec2(cos(t), sin(t))*sqrt(float(i) + .5)*.0027, s.z - .0012)); }
  return a*.2;
}
vec3 film(vec3 c) { // ACES fit, then sRGB
  c = mat3(.59719,.076,.0284, .35458,.90834,.13383, .04823,.01566,.83777)*c*1.45; c = (c*(c + .0245786) - .000090537)/(c*(.983729*c + .432951) + .238081);
  c = clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602)*c, 0., 1.); return mix(12.92*c, 1.055*pow(c, vec3(1./2.4)) - .055, step(.0031308, c));
}
void main() {
  vec4 A = mats[mat*2], B = mats[mat*2+1]; int kind = int(B.w); vec3 V = normalize(eye - P), n = normalize(N); if (dot(n, V) < 0.) n = -n;
  float nv = max(dot(n, V), 0.), a = 1. - smoothstep(fade.x, fade.y, length(P.xy - body.xy)), ring = 0.;
  if (kind == 2) { float r = length(P.xy - anchor), w = fwidth(r); ring = smoothstep(.0065 + w, .0065, abs(r - .11)) + smoothstep(.014 + w, .014, r) + .22*exp(-abs(r - .11)*22.); }
  vec3 mark = mix(VIOLET, AMBER, odd)*1.5;
#ifdef SPLIT
  if (gl_FragCoord.x < wipe) { // the planner's side: only poses, over a ghost of the room
    if (kind == 1) discard; if (kind == 5) { O = vec4(film(A.rgb*.8), 1.); return; }
    float f = pow(1. - nv, 2.5); vec3 c = VIOLET*(.012 + .1*f);
    if (kind == 2) { vec2 g = abs(fract(P.xy/.25 - .5) - .5)*.25; float w = fwidth(P.x) + fwidth(P.y); c = VIOLET*.03 + vec3(.3,.27,.5)*(1. - smoothstep(.004, .004 + w, length(g))) + mark*ring; }
    O = vec4(film(c)*a, a); return;
  }
  if (kind == 5) discard;
#endif
  if (kind == 3 || a <= 0.) { O = vec4(vec3(.86,.92,.96)*a, a); return; }
  vec3 alb = A.rgb, c; vec2 t = vec2(T.x, 1. - T.y); if (kind == 2) alb *= texture(floorT, t).rgb; else if (A.w >= 0.) alb *= texture(tex, vec3(t, A.w)).rgb;
  float rough = B.x, metal = B.y, sh; vec3 K = normalize(vec3(body.xy*-.45 + vec2(.1, 0.), 3.6)), R = reflect(-V, n), F0 = mix(vec3(.04), alb, metal), F = F0 + (max(vec3(1. - rough), F0) - F0)*pow(1. - nv, 5.);
  float open = max(0., cloth[2].z - cloth[0].z); vec3 toW = vec3((cloth[2].z + cloth[0].z)*.5, 2.86, 1.25) - P; float d2 = dot(toW, toW), win = open*max(dot(n, toW)/sqrt(d2), 0.)*max(toW.y, 0.)/sqrt(d2)/(d2 + .5);
  sh = kind == 1 || dot(n, K) > 0. ? lit() : 1.;
  if (kind == 1 || kind == 4) { // no baked light: ambient, key and window
    vec3 E = mix(vec3(.17,.135,.115), vec3(.34,.34,.35), n.z*.5 + .5) + vec3(1.,.93,.84)*.42*max(dot(n, K), 0.)*sh + vec3(.9,.97,1.)*win*.9;
    c = alb*E*ao*(1. - metal*.6);
  } else { c = alb*(textureLod(light, vec2(L.x, 1. - L.y), 0.).rgb*4.5*(1. - .62*(1. - sh)*smoothstep(0., .5, dot(n, K))) + vec3(.9,.97,1.)*win*.16)*(1. - metal*.45); }
  if (kind == 2) {
    vec2 u = gl_FragCoord.xy/res; vec3 m = textureLod(mirror, u, 1.5).rgb + textureLod(mirror, u + vec2(.0025, .004), 1.5).rgb + textureLod(mirror, u - vec2(.0025, .004), 1.5).rgb;
    c += m/3.*gloss*(.1 + .75*pow(1. - nv, 3.)); c += mark*ring;
  } else if (B.z > .15) c += studio(R, rough)*F*B.z*mix(.55, 1., sh);
  if (kind == 1) c += pow(1. - nv, 3.)*mix(vec3(.12,.5,.42), VIOLET*1.1, smoothstep(-.4, .4, dot(n, cross(V, vec3(0.,0.,1.)))))*.38;
  O = vec4(res.x < 0. ? c : film(c), 1.)*a; if (kind == 6) O *= .45;
}`;

const SHADOW = HEAD + 'void main() {}';

// Each executed chunk is one instanced strip per wrist and ankle, a spline through its 20 keyframes.
const RIBBON_V = HEAD + `
uniform highp isampler2D keys; uniform sampler2D chunks; uniform mat4 toRoom; uniform float s; uniform int now;
out float k, x, alpha, live; flat out float reach, first; flat out vec3 tint;
vec3 at(float t, int e, int c) {
  int i = clamp(int(t), 0, 18); float f = t - float(i); vec3 p[4]; for (int j = 0; j < 4; j++) p[j] = vec3(texelFetch(keys, ivec2(clamp(i + j - 1, 0, 19)*4 + e, c), 0).xyz)/4000.;
  return .5*(2.*p[1] + f*(p[2] - p[0] + f*(2.*p[0] - 5.*p[1] + 4.*p[2] - p[3] + f*(3.*(p[1] - p[2]) + p[3] - p[0]))));
}
void main() {
  int c = gl_InstanceID/4, e = gl_InstanceID%4, old = now - c; vec4 C = texelFetch(chunks, ivec2(c, 0), 0); x = float(gl_VertexID & 1)*2. - 1.; k = float(gl_VertexID >> 1)/3.;
  live = old == 0 ? 1. : 0.; first = c == 0 ? 0. : C.z/3.; reach = old == 0 ? min(19., (C.z + s - C.x)/3.) : min(19., (C.z + C.y - C.x)/3.);
  alpha = old < 0 || old > 19 ? 0. : old == 0 ? min(1., .25 + (s - C.x)/8.) : 1. - float(old)/20.; tint = c%2 == 1 ? AMBER : VIOLET;
  vec3 p = (toRoom*vec4(at(k, e, c), 1.)).xyz, q = (toRoom*vec4(at(min(19., k + 1.2), e, c), 1.)).xyz, r = (toRoom*vec4(at(max(0., k - 1.2), e, c), 1.)).xyz;
  vec3 w = cross(q - r, eye - p); p += w/max(length(w), 1e-6)*x*(e < 2 ? .03 : .026)*(.6 + .4*smoothstep(.002, .02, length(q - r))); gl_Position = alpha > 0. ? VP*vec4(p, 1.) : vec4(2., 2., 2., 1.);
}`;
const RIBBON_F = HEAD + `
in float k, x, alpha, live; flat in float reach, first; flat in vec3 tint; out vec4 O; uniform float dim;
void main() {
  float r = abs(x)/.3, w = fwidth(r), core = smoothstep(1. + w, 1. - w, r), done = step(first, k)*step(k, reach), next = live*step(reach, k)*mix(.9, .35, smoothstep(reach, 19., k));
  float a = (done*mix(.8, 1., live) + next)*alpha*dim, tip = live*exp(-pow((k - reach)*1.6, 2.)), bump = sqrt(max(0., 1. - r*r));
  vec3 c = sqrt(mix(tint, vec3(1.), .3*next*(1. - done) + .6*tip))*(.55 + .45*bump) + .35*pow(bump, 12.);
  float halo = exp(-r*1.5)*(.16 + .5*tip)*a*smoothstep(1., .6, abs(x)); O = vec4(c, 1.)*core*a + vec4(sqrt(tint)*halo, 0.)*(1. - core*a);
}`;

export const SHADERS = { surface: [VERTEX, surface(false)], split: [VERTEX, surface(true)], shadow: [VERTEX, SHADOW], ribbon: [RIBBON_V, RIBBON_F] };
