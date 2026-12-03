import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const contenedor = document.getElementById("juego");

const pantallaInicio = document.getElementById("pantallaInicio");
const pantallaPausa = document.getElementById("pantallaPausa");
const pantallaFinal = document.getElementById("pantallaFinal");
const hud = document.getElementById("hud");

const nivelTexto = document.getElementById("nivelTexto");
const llavesTexto = document.getElementById("llavesTexto");
const diamanteTexto = document.getElementById("diamanteTexto");
const alertasTexto = document.getElementById("alertasTexto");
const tiempoTexto = document.getElementById("tiempoTexto");
const mensaje = document.getElementById("mensaje");

const tituloFinal = document.getElementById("tituloFinal");
const textoFinal = document.getElementById("textoFinal");
const siguienteNivel = document.getElementById("siguienteNivel");

// ===== AJUSTES GRÁFICOS: cambia estos valores para equilibrar calidad y rendimiento =====
const GRAFICOS = {
    sombras: 2048,        // resolución del mapa de sombras (1024 = más rápido, 4096 = más nítido)
    radioSombra: 24,      // metros alrededor del jugador con sombras en tiempo real
    exposicion: 0.8,
    hemisferio: 0.6,
    sol: 2.6,
    entorno: 0.25,        // fuerza de los reflejos del entorno (metal de espadas, vidrio, piso)
    luzSala: 0.5,        // fuerza de las lámparas de sala (1 = como antes)
    lucesActivas: 6,      // luces de sala encendidas a la vez (menos = más FPS)
    pixelRatioMax: 1.75
};

const escena = new THREE.Scene();
escena.background = new THREE.Color(0x182633);
escena.fog = new THREE.Fog(0x182633, 25, 85);

const camara = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.15,
    110
);

const renderizador = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderizador.setSize(window.innerWidth, window.innerHeight);
renderizador.setPixelRatio(Math.min(window.devicePixelRatio, GRAFICOS.pixelRatioMax));
renderizador.toneMapping = THREE.ACESFilmicToneMapping;
renderizador.toneMappingExposure = GRAFICOS.exposicion;
renderizador.shadowMap.enabled = true;
renderizador.shadowMap.type = THREE.PCFSoftShadowMap;
contenedor.appendChild(renderizador.domElement);
// Reflejos de entorno (metal, vidrio y piso pulido)
try {
    escena.environment = new THREE.PMREMGenerator(renderizador).fromScene(new RoomEnvironment(), 0.04).texture;
    escena.environmentIntensity = GRAFICOS.entorno;
} catch (e) { console.log("Reflejos de entorno no disponibles", e); }

const cargador = new GLTFLoader();
const modelos = {};
const teclas = {};

let jugador = null;
let guardias = [];
let objetos = [];
let paredes = [];
let puerta = null;
let reloj = new THREE.Clock();

let nivelActual = 0;
let llaves = 0;
let bonos=[], monedas=0, gastado=0, nitroHasta=0;
let nombreJugador="";
let diamante = false;
let joya = null;
let alertas = 0;
let tiempo = 0;
let estado = "menu";
let mezcladores = [];
let velocidadJugador = 4;
let agachado = false;
let alturaSalto = 0, velocidadSalto = 0, enSuelo = true;
let plataformas = [];
let pisoConstruccion=0, camarasSeguridad=[], exhibiciones=[];
const ALT=4.8;
const pisoActual=()=>alturaSalto>=ALT-.15?1:0;
const busquedaTexto = document.getElementById("busquedaTexto");
let ultimaPosicion = new THREE.Vector3();
// ===== Recursos y estado de los gráficos nuevos =====
let mats = {};                    // materiales compartidos del nivel actual
const desechables = [];           // texturas/geometrías propias que se liberan al cambiar de nivel
const marcar = o => { desechables.push(o); return o; };
const recursosGLB = new Set();    // geometrías y materiales de modelos en caché (no se liberan)
let lucesSala = [], contLuces = 0;
let sol = null, casters = [], sombrasPiso = -1;
let focosArte = [], giratorios = [], polvo = null;
let mallaGuardia = [null, null];
let velMov = 0, faseBob = 0, distPaso = 0, bufRuido = null;
const arteCache = {};
const DIR_SOL = new THREE.Vector3(.3, 1, .2).normalize();
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _ejeY = new THREE.Vector3(0, 1, 0);
const ACABADOS = [
    { tinte: .12, alfombra: 0x8a1c2e, borde: 0xd9b25a },
    { tinte: .28, alfombra: 0x1d5f73, borde: 0xe0b84a },
    { tinte: .45, alfombra: 0x4b2c72, borde: 0xc9d2e0 }
];
// Aviso de errores en pantalla (por si el juego se detiene al cargar)
const avisoError = document.createElement('div');
avisoError.style.cssText = 'position:fixed;left:10px;right:10px;bottom:10px;z-index:9999;background:#300;color:#fff;font:14px monospace;padding:10px;border:2px solid #f55;border-radius:6px;display:none;white-space:pre-wrap;max-height:40vh;overflow:auto';
document.body.appendChild(avisoError);
function mostrarError(t) { avisoError.textContent = 'ERROR: ' + t; avisoError.style.display = 'block'; }
window.addEventListener('error', e => mostrarError((e.message || '') + ' (' + (e.filename || '').split('/').pop() + ':' + e.lineno + ')'));
window.addEventListener('unhandledrejection', e => mostrarError(String(e.reason && (e.reason.stack || e.reason.message) || e.reason)));
const pista = document.createElement('div'); pista.id = 'pista'; hud.appendChild(pista);


const niveles = [
 {nombre:'Galería de arte', dificultad:'Fácil', largo:110, ancho:36, salas:5, puertas:[0,-10,10,0], velocidad:1.8, alcance:5, color:0x596775, piso:0xc4b9a6},
 {nombre:'Museo egipcio', dificultad:'Medio', largo:140, ancho:42, salas:6, puertas:[-13,13,-13,13,0], velocidad:2.0, alcance:6, color:0x91734e, piso:0xd1b17b},
 {nombre:'Bóveda imperial', dificultad:'Difícil', largo:170, ancho:48, salas:7, puertas:[15,-15,0,15,-15,0], velocidad:2.25, alcance:7, color:0x384657, piso:0x8595a5}
].map((n,i)=>({...n, tiempo:[480,420,360][i], guardias:Array([8,11,14][i]).fill(['NivelFacil.glb','NivelMedio.glb','NivelDificil.glb'][i])}));
const mapa=()=>niveles[nivelActual];
const centroSala=i=>mapa().largo/2-(i+.5)*mapa().largo/mapa().salas;
const llavesMapa=()=>[1,Math.floor(mapa().salas/2),mapa().salas-2].map((i,j)=>[j%2===0?-mapa().ancho/2+5:mapa().ancho/2-5,centroSala(i)]);
const salidaZ=()=>-mapa().largo/2+2;

let giro=0, inclinacion=0, alarmaHasta=0, audio;
const mira=document.createElement('div'); mira.id='mira'; mira.textContent='+'; hud.appendChild(mira);
function sonido(alarma=false) {
    if (!audio) return;
    const o=audio.createOscillator(), g=audio.createGain(), t=audio.currentTime;
    o.type=alarma?'triangle':'sine'; o.frequency.setValueAtTime(alarma?650:880,t);
    if(alarma) for(let i=1;i<12;i++) o.frequency.setValueAtTime(i%2?1050:650,t+i*.18);
    g.gain.setValueAtTime(.09,t); g.gain.exponentialRampToValueAtTime(.001,t+(alarma?2.2:.2));
    o.connect(g); g.connect(audio.destination); o.start(); o.stop(t+(alarma?2.2:.2));
}
let ambiente = null;
function iniciarAmbiente() {
    if (!audio || ambiente) return;
    const volumen = audio.createGain();
    volumen.gain.value = 0;
    volumen.connect(audio.destination);
    const tonos = [55, 82.41, 116.54].map((f,i) => {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = i === 0 ? 'sine' : 'triangle';
        o.frequency.value = f;
        g.gain.value = i === 0 ? .6 : .15;
        o.connect(g); g.connect(volumen); o.start();
        return o;
    });
    ambiente = {volumen, tonos};
}
function actualizarAmbiente() {
    if (!ambiente) return;
    const t = audio.currentTime;
    const intensidad = estado === 'jugando' ? (.035 + alertas*.012)*( .65 + .35*Math.sin(t*(1.8+alertas))) : 0;
    ambiente.volumen.gain.setTargetAtTime(intensidad,t,.12);
    ambiente.tonos[2].frequency.setTargetAtTime(116.54+alertas*8,t,.2);
}
function capturarMouse(){
    try { if(!audio) audio=new (window.AudioContext||window.webkitAudioContext)(); audio.resume(); iniciarAmbiente(); } catch(e) {}
    try { const r=contenedor.requestPointerLock(); if(r?.catch) r.catch(()=>{}); } catch(e) {}
}
contenedor.addEventListener('click',()=>{if(estado==='jugando'&&!document.pointerLockElement) capturarMouse();});
document.addEventListener('mousemove',e=>{if(estado==='jugando'&&document.pointerLockElement===contenedor){giro-=e.movementX*.002; inclinacion=THREE.MathUtils.clamp(inclinacion-e.movementY*.002,-1.35,1.35);}});
function alerta(){
    if(performance.now()<alarmaHasta || estado!=='jugando') return;
    alarmaHasta=performance.now()+2500; alertas++; sacudida=.6; sonido(true); actualizarHUD();
    if(alertas>=3) terminarJuego(false,'Se activaron demasiadas alarmas.');
}

function cargarModelo(nombre) {
    return new Promise((resolve, reject) => {
        if (modelos[nombre]) {
            resolve(modelos[nombre]);
            return;
        }

        cargador.load(
            "./Texturas/" + nombre,
            function (resultado) {
                modelos[nombre] = resultado; protegerRecursos(resultado);
                resolve(resultado);
            },
            undefined,
            function (error) {
                console.log("No se pudo cargar el modelo: " + nombre, error);
                reject(error);
            }
        );
    });
}

function prepararPersonaje(modeloOriginal, x, z, esJugador, velocidad, recorrido) {
    const personaje = SkeletonUtils.clone(modeloOriginal.scene);

    const caja = new THREE.Box3().setFromObject(personaje);
    const tamano = new THREE.Vector3();
    const centro = new THREE.Vector3();
    caja.getSize(tamano);
    caja.getCenter(centro);

    let escala = 1.7 / Math.max(tamano.y, 0.01);
    if (tamano.y > 20) {
        escala = 1.7 / tamano.y;
    }

    personaje.scale.setScalar(escala);
    personaje.position.set(
        x - centro.x * escala,
        -caja.min.y * escala,
        z - centro.z * escala
    );

    personaje.traverse(function (parte) {
        if (parte.isMesh) {
            parte.castShadow = true;
            parte.receiveShadow = true;
        }
    });

    const grupo = new THREE.Group();
    personaje.position.set(-centro.x*escala,-caja.min.y*escala,-centro.z*escala);
    grupo.add(personaje); grupo.position.set(x,0,z); escena.add(grupo);
    if(esJugador) soloSombra(personaje);
    // Aro rojo en el piso: muestra el alcance de visión del guardia (más brillante al perseguirte)
    let aro = null;
    if(!esJugador){
        const alc = mapa().alcance;
        aro = new THREE.Mesh(new THREE.RingGeometry(alc-.18, alc, 48), new THREE.MeshBasicMaterial({color:0xff2a2a, transparent:true, opacity:.2, side:THREE.DoubleSide, depthWrite:false}));
        aro.rotation.x = -Math.PI/2; aro.position.y = .07; grupo.add(aro);
    }

    let mezclador = null;
    if (modeloOriginal.animations && modeloOriginal.animations.length > 0) {
        mezclador = new THREE.AnimationMixer(personaje);
        const accion = mezclador.clipAction(modeloOriginal.animations[0]);
        accion.play();
        mezcladores.push(mezclador);
    }

    return {
        modelo: grupo,
        x: x,
        z: z,
        velocidad: velocidad,
        mezclador: mezclador,
        recorrido: recorrido || null,
        punto: 0,
        direccion: 1,
        detectado: false,
        esJugador: esJugador, aro: aro
    };
}


function cajaMuseo(x,y,z,w,h,d,color){
 const geo=new THREE.BoxGeometry(w,h,d), esMat=color&&(color.isMaterial||Array.isArray(color));
 if(esMat){ if(Array.isArray(color)) uvPiso(geo,w,d,3.2); else uvCaja(geo,w,h,d,1.6); }
 const m=new THREE.Mesh(geo,esMat?color:new THREE.MeshStandardMaterial({color,roughness:.75}));
 m.position.set(x,y,z);m.receiveShadow=true;m.castShadow=h>.4&&Math.max(w,d)<20;escena.add(m);return m;
}
function construirSegundoPiso(){
 const n=mapa(), z=n.largo/2-11, a=n.ancho/2;
 // Opening for staircase: x -3..3, z-7..z+7.
 for(const [x,zz,w,d] of [[-(a+3)/2,0,a-3,n.largo],[(a+3)/2,0,a-3,n.largo],[0,(-n.largo/2+z-7)/2,6,z-7+n.largo/2],[0,(n.largo/2+z+7)/2,6,n.largo/2-z-7]]){
  cajaMuseo(x,ALT-.15,zz,w,.3,d,mats.losa); plataformas.push({x,z:zz,ancho:w,fondo:d,alto:ALT,base:ALT-.3,losa:true});
 }
 // Staircase, rising towards the back of the museum.
 for(let i=0;i<20;i++){const h=(i+1)*ALT/20, zz=z+6.65-i*.70; cajaMuseo(0,h/2,zz,3.2,h,.70,mats.escalon);plataformas.push({x:0,z:zz,ancho:3.2,fondo:.70,alto:h,base:0,escalon:true});}
 pisoConstruccion=ALT;
 for(const zz of [-n.largo/2,n.largo/2])crearPared(0,2.25,zz,n.ancho,4.5,.6);
 for(const x of [-a,a])crearPared(x,2.25,0,.6,4.5,n.largo);
 for(let i=0;i<n.salas-1;i++){const zz=n.largo/2-(i+1)*n.largo/n.salas,x=-n.puertas[i], l=x-2.5+a,r=a-x-2.5;crearPared(-a+l/2,2.25,zz,l,4.5,.55);crearPared(a-r/2,2.25,zz,r,4.5,.55);}
 // Rails along the staircase opening, with exit at the upper landing.
 for(const x of [-3,3])crearPared(x,.55,z,.15,1.1,14);
 pisoConstruccion=0;
 cajaMuseo(0,ALT+4.65,0,n.ancho,.3,n.largo,0x59616a);
}
async function salasTematicas(){
 const n=mapa(), archivos=['joya.glb','joya1.glb','dinoesqueleto.glb','dinoesqueleto2.glb','esqueleto.glb','Camara.glb'];
 const modelos=await Promise.all(archivos.map(cargarModelo));
 const cuadros=await Promise.all(['cuadro.glb','cuadro2.glb','cuadro3.glb'].map(cargarModelo));
 for(let f=0;f<2;f++)for(let i=0;i<n.salas;i++){
  const y=f*ALT,z=centroSala(i), tipo=(i+f+nivelActual)%3, nombre=['Joyería','Pinturas','Fósiles y dinosaurios'][tipo];
  if(f){luzSala(0,y+4,z);cajaMuseo(0,y+4.4,z,3,.12,.65,0xffe8bb);}
  const lienzo=document.createElement('canvas');lienzo.width=512;lienzo.height=128;const ctx=lienzo.getContext('2d');ctx.fillStyle='#202832';ctx.fillRect(0,0,512,128);ctx.fillStyle='#ffe0a0';ctx.font='bold 40px Arial';ctx.textAlign='center';ctx.fillText(nombre,256,78);const cartel=new THREE.Mesh(new THREE.PlaneGeometry(4,1),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(lienzo),side:THREE.DoubleSide}));cartel.rotation.y=Math.PI/2;cartel.position.set(-n.ancho/2+.32,y+3.5,z);escena.add(cartel);
  if(tipo!==1){const x=n.ancho/2-5, zz=z+1, h=tipo===2?.35:1; pisoConstruccion=y;crearPared(x,h/2,zz,tipo===2?5:2,h,tipo===2?4:2);pisoConstruccion=0;
   const obj=modeloAjustado(tipo===1?cuadros[i%3]:modelos[tipo===0?i%2:2+i%3],tipo===2?4.7:1.7,tipo===2?3:1.5,tipo===2?3.7:1.7);apoyarModelo(obj,x,y+h,zz);escena.add(obj);exhibiciones.push({x,z:zz,y,nombre});}
  if(f && i>0){
   const lado=i%2?1:-1, px=lado*(n.ancho/2-5), pz=z-6; pisoConstruccion=ALT; crearPared(px,.4,pz,2.5,.8,2); pisoConstruccion=0; const pieza=modeloAjustado(modelos[tipo===2?0:2+i%3],2.2,1.8,1.8); apoyarModelo(pieza,px,ALT+.8,pz); escena.add(pieza); exhibiciones.push({x:px,z:pz,y:ALT,nombre});
pisoConstruccion=ALT; crearPared(-4,.55,z+3,3,1.1,2); crearPared(5,.75,z-4,2,1.5,3); pisoConstruccion=0;}
  if(f){for(const lado of [-1,1]) colocarCuadro(cuadros[(i+f+(lado>0?1:0))%3],lado,z-3,y);}
  const x=-n.ancho/2+.65, cam=modeloAjustado(modelos[5],.7,.65,.8);cam.rotation.y=-Math.PI/2;apoyarModelo(cam,x,y+3.1,z-3);cam.updateMatrixWorld(true);cam.position.x+=(-n.ancho/2+.32)-new THREE.Box3().setFromObject(cam).min.x;escena.add(cam);camarasSeguridad.push({x,z:z-3,y,fase:i,activado:false,modelo:cam});
 }
}

// Exhibición de cerámica en el segundo piso.
async function crearCeramicas(){
 const n=mapa();
 for(let i=0;i<4;i++){
  const sala=1+Math.floor(i*(n.salas-2)/3);
  const z0=centroSala(sala), lado=(i+nivelActual)%2?1:-1;
  let lugar=null;
  for(const dz of [6,-8,8,-5,3,-3]){
   const x=lado*(n.ancho/2-2.7), z=z0+dz;
   if(Math.abs(z-z0)>n.largo/n.salas/2-2.5)continue;
   if(paredes.some(p=>p.base===ALT&&Math.abs(x-p.x)<p.ancho/2+2&&Math.abs(z-p.z)<p.fondo/2+2))continue;
   if(llavesMapa().some(([kx,kz],j)=>j===1&&Math.hypot(x-(-n.ancho/2+5),z-(kz-1))<3))continue;
   lugar={x,z};break;
  }
  if(!lugar)continue;
  const {x,z}=lugar;
  const original=await cargarModelo('Jarra'+(i+1)+'.glb');
  const pieza=modeloAjustado(original,1.35,1.45,1.35);
  pisoConstruccion=ALT;
  crearPared(x,.48,z,1.9,.96,1.9);
  pisoConstruccion=0;
  apoyarModelo(pieza,x,ALT+.96,z);escena.add(pieza);
  cajaMuseo(x,ALT+.98,z,1.95,.04,1.95,0x9c8253);
  const lienzo=document.createElement('canvas');lienzo.width=256;lienzo.height=64;
  const ctx=lienzo.getContext('2d');ctx.fillStyle='#26313a';ctx.fillRect(0,0,256,64);
  ctx.fillStyle='#ffe0a0';ctx.font='bold 22px Arial';ctx.textAlign='center';ctx.fillText('CERÁMICA '+(i+1),128,40);
  const cartel=new THREE.Mesh(new THREE.PlaneGeometry(1.4,.35),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(lienzo)}));
  cartel.rotation.y=-lado*Math.PI/2;cartel.position.set(x-lado*.965,ALT+.65,z);escena.add(cartel);
  exhibiciones.push({x,z,y:ALT,nombre:'Cerámica antigua — pieza '+(i+1)});
 }
}

function colocarCuadro(original,lado,z,y){
 const cuadro=new THREE.Group(), pieza=original.scene.clone(true);
 const inicial=new THREE.Box3().setFromObject(pieza), tam=inicial.getSize(new THREE.Vector3());
 if(tam.x<tam.z*.2) pieza.rotation.y=Math.PI/2;
 pieza.updateMatrixWorld(true);const caja=new THREE.Box3().setFromObject(pieza), t=caja.getSize(new THREE.Vector3());
 const escala=Math.min(3.4/t.x,2.2/t.y);pieza.scale.multiplyScalar(escala);pieza.updateMatrixWorld(true);
 const centro=new THREE.Box3().setFromObject(pieza).getCenter(new THREE.Vector3());pieza.position.sub(centro);cuadro.add(pieza);
 cuadro.rotation.y=-lado*Math.PI/2;cuadro.position.set(0,y+2.25,z);cuadro.updateMatrixWorld(true);
 const b=new THREE.Box3().setFromObject(cuadro,true), cara=lado*(mapa().ancho/2-.3);
 cuadro.position.x=cara-(lado>0?b.max.x:b.min.x)-lado*.015;escena.add(cuadro); cuadro.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
}
function revisarCamaras(){if(!jugador)return;const p=jugador.modelo.position;for(const c of camarasSeguridad){const dx=p.x-c.x,dz=p.z-c.z, ang=Math.atan2(dz,dx), barrido=Math.sin(performance.now()*.001+c.fase)*.7;const toca=Math.abs(alturaSalto-c.y)<1.5&&dx>0&&Math.hypot(dx,dz)<6+nivelActual&&Math.abs(ang-barrido)<.35&&!agachado;if(toca&&!c.activado&&!paredes.some(w=>{if(c.y+1.5>=w.alto||c.y+1.5<(w.base??0))return false;for(let k=1;k<12;k++){let x=c.x+dx*k/12,z=c.z+dz*k/12;if(Math.abs(x-w.x)<w.ancho/2&&Math.abs(z-w.z)<w.fondo/2)return true;}return false;}))alerta();c.activado=toca;}}

function crearSuelo() {
 const {ancho,largo,salas,puertas,piso}=mapa();
 crearPisoMadera(); crearAlfombra();
 for(const z of [-largo/2,largo/2]) crearPared(0,2.25,z,ancho,4.5,.6);
 for(const x of [-ancho/2,ancho/2]) crearPared(x,2.25,0,.6,4.5,largo);
 for(let i=0;i<salas-1;i++){
  const z=largo/2-(i+1)*largo/salas, x=puertas[i], hueco=4.5;
  const izq=x-hueco/2+ancho/2, der=ancho/2-x-hueco/2;
  crearPared(-ancho/2+izq/2,2.25,z,izq,4.5,.55);crearPared(ancho/2-der/2,2.25,z,der,4.5,.55);
 }
 for(const [x,z] of llavesMapa()){
  crearPared(x-3,1.6,z,.4,3.2,6);crearPared(x+3,1.6,z,.4,3.2,6);crearPared(x,1.6,z-3,6,3.2,.4);
 }
}

function crearPared(x, y, z, ancho, alto, fondo) {
    // Bloques bajos = piedra/mármol; muros altos = yeso con zócalo y cornisa
    const bloque = alto < 3 && ancho < 8 && fondo < 8;
    const geo = bloque ? uvCaja(new THREE.BoxGeometry(ancho, alto, fondo), ancho, alto, fondo, 1.6, 1.6)
                       : uvCaja(new THREE.BoxGeometry(ancho, alto, fondo), ancho, alto, fondo, 4, 4.5);
    const pared = new THREE.Mesh(geo, bloque ? mats.bloque : mats.pared);
    pared.position.set(x, y+pisoConstruccion, z);
    pared.castShadow = true;
    pared.receiveShadow = true;
    escena.add(pared);
    paredes.push({
        x: x,
        z: z,
        ancho: ancho,
        fondo: fondo, alto: y+alto/2+pisoConstruccion, base:pisoConstruccion
    });
}

function modeloAjustado(original, ancho, alto, fondo) {
 const grupo=new THREE.Group(), m=original.scene.clone(true);
 const caja=new THREE.Box3().setFromObject(m), t=caja.getSize(new THREE.Vector3()), c=caja.getCenter(new THREE.Vector3());
 const e=Math.min(ancho/Math.max(t.x,.001),alto/Math.max(t.y,.001),fondo/Math.max(t.z,.001));
 m.scale.multiplyScalar(e); m.position.sub(c.multiplyScalar(e)); activarSombras(m); grupo.add(m); return grupo;
}
// Alinea la base real del modelo con la superficie de apoyo.
function apoyarModelo(objeto, x, y, z) {
 objeto.position.set(x,0,z);
 objeto.updateMatrixWorld(true);
 const caja=new THREE.Box3().setFromObject(objeto,true);
 objeto.position.y=y-caja.min.y;
 objeto.updateMatrixWorld(true);
}
async function crearDecoracion(){
 const recursos=await Promise.all(['cuadro.glb','Escultura1.glb','Escultura2.glb','Escultura3.glb','Escultura4.glb','cuadro2.glb','cuadro3.glb'].map(cargarModelo));
 const oro=new THREE.MeshStandardMaterial({color:0xc49a55,metalness:.55,roughness:.35});
 const {ancho,largo,salas}=mapa();
 const techo=new THREE.Mesh(new THREE.BoxGeometry(ancho,.3,largo),new THREE.MeshStandardMaterial({color:0x59616a}));techo.position.y=ALT+4.65;
 for(let i=0;i<salas;i++){
  const z=centroSala(i);
  for(const x of [-ancho/4,ancho/4]){
   const col=new THREE.Mesh(new THREE.CylinderGeometry(.45,.6,4.5,12),oro);col.position.set(x,2.25,z-5);col.castShadow=col.receiveShadow=true;escena.add(col);paredes.push({x,z:z-5,ancho:1.2,fondo:1.2,base:0,alto:4.5});
   crearPared(x,.55,z+5,2.2,1.1,2.2);
   const pieza=modeloAjustado(recursos[1+(i+(x>0?1:0)+nivelActual)%4],1.9,1.8,1.9);
   apoyarModelo(pieza,x,1.1,z+5);escena.add(pieza);
  }
  for(const x of (i===0?[-ancho/3,ancho/3]:[-ancho/3,0,ancho/3])){
   const lampara=new THREE.Mesh(new THREE.BoxGeometry(3,.12,.65),new THREE.MeshBasicMaterial({color:0xffe8bb}));lampara.position.set(x,4.42,z);escena.add(lampara);
  }
  luzSala(0,4.1,z);
  for(const lado of [-1,1]) colocarCuadro(recursos[[0,5,6][(i+(lado>0?1:0)+nivelActual)%3]],lado,z+2,0);
  if(i>0&&i<salas-1){
   if(nivelActual===0) { crearPared(-3,.65,z+3,4,1.3,1.5); crearPared(4,.5,z-4,2,1,2); }
   if(nivelActual===1) { for(const x of [-5,5]) { crearPared(x,.6,z+3,3,1.2,3); const piramide=new THREE.Mesh(new THREE.ConeGeometry(1.5,1.8,4),oro); piramide.position.set(x,2.1,z+3); escena.add(piramide); } crearPared(i%2?7:-7,1.5,z-4,5,3, .6); }
   if(nivelActual===2) { crearPared(-5,1.5,z+3, .7,3,7); crearPared(5,1.5,z-3,.7,3,7); crearPared(i%2?9:-9,.8,z,3,1.6,3); }
  }
 }
}
// Plataformas transitables: saltos y entrepisos de exhibicion.
function crearParkour(){
 const material=new THREE.MeshStandardMaterial({color:0x786b53,roughness:.75});
 // Rutas opcionales en las salas: se pueden rodear o saltar.
 for(const base of [0,ALT]) for(let i=0;i<mapa().salas;i++){
  const z=centroSala(i), x=(i%2?1:-1)*8;
  for(const [dz,h] of [[-1.8,.4],[0,.8],[1.8,.4]]){
   const w=2.4,d=1.65;
   if(paredes.some(p=>(p.base??0)===base && Math.abs(x-p.x)<(w+p.ancho)/2+.5 && Math.abs(z+dz-p.z)<(d+p.fondo)/2+.5)) continue;
   const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
   m.position.set(x,base+h/2,z+dz); escena.add(m); m.receiveShadow=true; m.castShadow=true;
   plataformas.push({x,z:z+dz,ancho:w,fondo:d,alto:base+h,base});
  }
 }
}
function sobrePlataforma(p,x,z){return Math.abs(x-p.x)<p.ancho/2+.12 && Math.abs(z-p.z)<p.fondo/2+.12;}
function bloqueaPlataforma(x,z){return plataformas.some(p=>sobrePlataforma(p,x,z)&&alturaSalto<p.alto-(p.escalon?.28:.06) && alturaSalto+1.75>(p.base??0) && !p.losa);}
async function crearLlaves(){
 const original=await cargarModelo('llave.glb');
 for(const [x,z] of llavesMapa()){
 const llave=new THREE.Group();const modelo=original.scene.clone(true);const caja=new THREE.Box3().setFromObject(modelo), tam=caja.getSize(new THREE.Vector3()), centro=caja.getCenter(new THREE.Vector3());const escala=.85/Math.max(tam.x,tam.y,tam.z,.001);modelo.scale.setScalar(escala);modelo.position.copy(centro.multiplyScalar(-escala));llave.add(modelo);apoyarModelo(llave,objetos.length===1?-mapa().ancho/2+5:x,objetos.length===1?ALT:0,z-1);escena.add(llave);objetos.push(llave);
 }
}

async function crearDiamante() {
 joya=modeloAjustado(await cargarModelo('diamantes.glb'),1.3,1.3,1.3);
 apoyarModelo(joya,0,ALT,centroSala(mapa().salas-1)); escena.add(joya);
}

async function crearSalida() {
    const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.5, 1.5, 0.08, 32),
        new THREE.MeshStandardMaterial({
            color: 0x20c878,
            emissive: 0x075b30
        })
    );
    base.position.set(0, 0.05, salidaZ());
    escena.add(base);

    puerta = new THREE.Mesh(
        new THREE.BoxGeometry(3, 3, 0.35),
        new THREE.MeshStandardMaterial({ color: 0x8c5b2e })
    );
    puerta.position.set(0, 1.5, salidaZ()-1.2);
    puerta.castShadow = true;
    escena.add(puerta);
    puerta.visible=false;
    const marco=modeloAjustado(await cargarModelo('Puerta.glb'),3,3,.65);
    apoyarModelo(marco,0,0,salidaZ()-1.2); escena.add(marco);
}

function crearLaseres(){
 const n=mapa();
 for(const base of [0,ALT]) for(let i=0;i<n.salas-1;i++){
  const z=n.largo/2-(i+1)*n.largo/n.salas, x=base?-n.puertas[i]:n.puertas[i], w=base?5:4.5;
  if(Math.abs(z-(n.largo/2-11))<8 && Math.abs(x)<5)continue;
  const y=base+(i%2?1.25:.25), laser=new THREE.Mesh(new THREE.BoxGeometry(w,.035,.035),new THREE.MeshBasicMaterial({color:0xff2222}));
  laser.position.set(x,y,z);laser.userData.largo=w;escena.add(laser);laseres.push(laser);
  for(const lado of [-1,1]) cajaMuseo(x+lado*w/2,y,z,.15,.18,.18,0x8b1616);
 }
 for(const base of [0,ALT]) for(const [i,off] of Array.from({length:n.salas-1},(_,q)=>q+1).flatMap(i=>(nivelActual===0?[-3]:[-3,6]).map(o=>[i,o]))){
  const z=centroSala(i)+off; const x=[0,-6,6,-10,10].find(x=>[-4,-2,0,2,4].every(d=>!bloqueoGuardia(x+d,z,base)));if(x===undefined)continue;
  const foco=new THREE.Mesh(new THREE.CircleGeometry(1.3,24),new THREE.MeshBasicMaterial({color:0xff1111,transparent:true,opacity:.32,depthWrite:false}));foco.rotation.x=-Math.PI/2;foco.position.set(x,base+.035,z);foco.userData={x,z,fase:i,radio:1.3,base};escena.add(foco);escaneos.push(foco);
 }
}
let escaneos=[];
let trampas=[], sacudida=0;

let laseres = [];

let humo = [];
function crearHumo() {
    const lienzo = document.createElement('canvas');
    lienzo.width = lienzo.height = 128;
    const ctx = lienzo.getContext('2d');
    const grad = ctx.createRadialGradient(64,64,0,64,64,64);
    grad.addColorStop(0,'rgba(210,220,230,0.45)');
    grad.addColorStop(.45,'rgba(190,205,220,0.18)');
    grad.addColorStop(1,'rgba(180,195,210,0)');
    ctx.fillStyle=grad; ctx.fillRect(0,0,128,128);
    const textura = new THREE.CanvasTexture(lienzo);
    for(let i=0;i<mapa().salas*5;i++) {
        const material = new THREE.SpriteMaterial({map:textura,transparent:true,opacity:.22,depthWrite:false});
        const nube = new THREE.Sprite(material);
        const x=(Math.random()-.5)*(mapa().ancho-6);
        const z=centroSala(Math.floor(i/5))+(Math.random()-.5)*5;
        nube.position.set(x,.35+Math.random()*.4,z);
        nube.scale.set(4,1.1,1);
        escena.add(nube); humo.push({nube,x,z,fase:Math.random()*6.28});
    }
}
function moverHumo() {
    const t=performance.now()/1000;
    for(const h of humo) {
        h.nube.position.x=h.x+Math.sin(t*.23+h.fase)*1.5;
        h.nube.position.z=h.z+Math.cos(t*.17+h.fase)*.8;
        h.nube.material.opacity=.18+.06*Math.sin(t*.5+h.fase);
    }
}
function limpiarEscena() {
    liberarEscena();
    if(sol){if(sol.dispose)sol.dispose();sol=null;}
    mallaGuardia=[null,null]; lucesSala=[]; casters=[]; sombrasPiso=-1; focosArte=[]; giratorios=[]; polvo=null; velMov=0;
    if(humo.length) humo[0].nube.material.map.dispose();
    for(const h of humo) h.nube.material.dispose();
    humo=[];
    while (escena.children.length > 0) {
        const objeto = escena.children[0];
        escena.remove(objeto);
    }
    guardias = [];
    objetos = []; bonos=[]; monedas=0; gastado=0; nitroHasta=0;
    paredes = [];
    plataformas = [];
    mezcladores = [];
    laseres = [];
    escaneos=[]; camarasSeguridad=[]; exhibiciones=[]; pisoConstruccion=0; trampas=[];
    jugador = null;
    puerta = null;
}

async function iniciarNivel(numero) {
    nivelActual = numero;
    for(const k in teclas) teclas[k]=false;
    camara.fov=65; camara.updateProjectionMatrix();
    capturarMouse(); giro=0; inclinacion=0; alarmaHasta=0; agachado=false; alturaSalto=0; velocidadSalto=0; enSuelo=true;
    llaves = 0;
    diamante = false;
    joya = null;
    alertas = 0;
    tiempo = niveles[nivelActual].tiempo;
    estado = "cargando";

    pantallaInicio.classList.add("oculto");
    pantallaPausa.classList.add("oculto");
    pantallaFinal.classList.add("oculto");
    hud.classList.remove("oculto");

    mensaje.textContent = "Cargando personajes...";
    limpiarEscena();

    crearLuces();
    mensaje.textContent = "Cargando: piso y materiales...";
    await prepararMateriales();
    crearSuelo();
    try {
        mensaje.textContent = "Cargando: decoración...";
        await crearDecoracion();
        construirSegundoPiso();
        mensaje.textContent = "Cargando: salas...";
        await salasTematicas();
        mensaje.textContent = "Cargando: cerámicas...";
        await crearCeramicas();
        crearParkour();
        mensaje.textContent = "Cargando: obstáculos...";
        await crearObstaculosExtra();
        mensaje.textContent = "Cargando: espadas y cuadros...";
        await crearArtePared();
        crearHumo();
        mensaje.textContent = "Cargando: diamante...";
        await crearDiamante();
        await crearSalida();
        crearLaseres();
        mensaje.textContent = "Cargando: llaves...";
        await crearLlaves();
        mensaje.textContent = "Cargando: bonos...";
        await crearBonos();
        ambienteVisual();
        mensaje.textContent = "Cargando: personajes...";
        const modeloLadron = await cargarModelo("YO.glb");
        jugador = prepararPersonaje(modeloLadron, 0, mapa().largo/2-3, true, 4.5, null);

        const datosNivel = niveles[nivelActual];
        for (let i = 0; i < datosNivel.guardias.length; i++) {
            const modeloGuardia = await cargarModelo(datosNivel.guardias[i]);
            const z = centroSala(Math.floor(i*(mapa().salas-1)/Math.max(1,datosNivel.guardias.length-1)));
            const base=i>=Math.floor(datosNivel.guardias.length/2)?ALT:0;
            const libres=[]; for(let zz=z-7;zz<=z+7;zz+=2)for(let xx=-mapa().ancho/2+2;xx<mapa().ancho/2-2;xx+=2)if(!bloqueoGuardia(xx,zz,base))libres.push([xx,zz]);
            const a=libres.slice((i*11)%Math.max(1,libres.length)).find(a=>libres.some(b=>Math.hypot(a[0]-b[0],a[1]-b[1])>5&&rutaLibre(a[0],a[1],b[0],b[1],base)))||libres[0];
            const b=libres.filter(b=>rutaLibre(a[0],a[1],b[0],b[1],base)).sort((b,c)=>Math.hypot(c[0]-a[0],c[1]-a[1])-Math.hypot(b[0]-a[0],b[1]-a[1]))[0];
            const ruta=[a,b];
            const pos = [ruta[0][0],0,ruta[0][1]];
            const guardia = prepararPersonaje(
                modeloGuardia,
                pos[0],
                pos[2],
                false,
                mapa().velocidad,
                ruta
            );
            guardia.modelo.position.y=base; guardias.push(guardia);
        }
        etiquetarSombras();
    } catch (error) {
        mensaje.textContent = "Error cargando un personaje. Revisa la carpeta Texturas.";
        console.log(error); mostrarError(String(error && (error.stack || error.message) || error));
        estado = "jugando";
        terminarJuego(false, "Error al cargar los modelos. Revisa Texturas.");
        return;
    }

    estado = "jugando";
    mensaje.textContent = nombreJugador + ", busca las 3 llaves de acceso";
    nivelTexto.textContent = (nivelActual + 1) + " - " + niveles[nivelActual].dificultad;
    actualizarHUD();
    actualizarCamara(0);
}

function actualizarHUD() {
    document.getElementById("bonosTexto").textContent=monedas*100-gastado+" | Nitro: "+Math.max(0,Math.ceil(nitroHasta))+"s";
    llavesTexto.textContent = llaves + "/3";
    diamanteTexto.textContent = diamante ? "Sí" : "No";
    alertasTexto.textContent = alertas + "/3";
    busquedaTexto.textContent = ["Normal", "Elevada", "Máxima", "Máxima"][alertas];
    const minutos = Math.floor(tiempo / 60);
    const segundos = Math.floor(tiempo % 60);
    tiempoTexto.textContent =
        String(minutos).padStart(2, "0") + ":" + String(segundos).padStart(2, "0");
}

function moverJugador(delta) {
    if (!jugador) return;
    const anterior=alturaSalto; velMov=0;
    velocidadSalto-=12*delta;
    alturaSalto+=velocidadSalto*delta;
    const pos=jugador.modelo.position;
    const suelo=Math.max(0,...plataformas.filter(p=>sobrePlataforma(p,pos.x,pos.z)&&p.alto<=anterior+(p.escalon?.28:.06)).map(p=>p.alto));
    enSuelo=velocidadSalto<=0&&alturaSalto<=suelo;
    if(enSuelo){alturaSalto=suelo;velocidadSalto=0;}

    let x = 0;
    let z = 0;

    if (teclas["w"] || teclas["ArrowUp"]) z -= 1;
    if (teclas["s"] || teclas["ArrowDown"]) z += 1;
    if (teclas["a"] || teclas["ArrowLeft"]) x -= 1;
    if (teclas["d"] || teclas["ArrowRight"]) x += 1;

    const direccion = new THREE.Vector3(x, 0, z);
    if (direccion.length() > 0) {
        direccion.normalize().applyAxisAngle(new THREE.Vector3(0,1,0),giro);
        let velocidad = teclas["Shift"] ? 7 : 5;
        if (agachado) velocidad = 2.2;
        else if(nitroHasta>0) velocidad=teclas["Shift"]?11:7.5;
        velMov = velocidad;

        const nuevoX = jugador.modelo.position.x + direccion.x * velocidad * delta;
        const nuevoZ = jugador.modelo.position.z + direccion.z * velocidad * delta;

        if (!chocaConPared(nuevoX, jugador.modelo.position.z) && !bloqueaPlataforma(nuevoX,jugador.modelo.position.z)) {
            jugador.modelo.position.x = nuevoX;
        }
        if (!chocaConPared(jugador.modelo.position.x, nuevoZ) && !bloqueaPlataforma(jugador.modelo.position.x,nuevoZ)) {
            jugador.modelo.position.z = nuevoZ;
        }

        jugador.modelo.rotation.y = Math.atan2(direccion.x, direccion.z);
    }
}

function chocaConPared(x, z, y=alturaSalto) {
    for (let i = 0; i < paredes.length; i++) {
        const p = paredes[i];
        if (
            y+0.8>(p.base??0) && y<(p.alto??4.5) && Math.abs(x - p.x) < p.ancho / 2 + 0.45 &&
            Math.abs(z - p.z) < p.fondo / 2 + 0.45
        ) {
            return true;
        }
    }
    return false;
}

function bloqueoGuardia(x,z,y){return chocaConPared(x,z,y)||plataformas.some(p=>!p.losa&&p.alto>y+.1&&(p.base??0)<y+1.7&&sobrePlataforma(p,x,z))||(y>=ALT&&Math.abs(x)<3.4&&Math.abs(z-(mapa().largo/2-11))<7.4);}
function rutaLibre(x,z,a,b,y){const n=Math.max(1,Math.ceil(Math.hypot(a-x,b-z)/.35));for(let j=0;j<=n;j++)if(bloqueoGuardia(x+(a-x)*j/n,z+(b-z)*j/n,y))return false;return true;}
function liberarGuardia(g,y,aPatrulla){
 const m=g.modelo;
 if(aPatrulla){const q=g.recorrido[g.punto];if(!bloqueoGuardia(q[0],q[1],y)){m.position.x=q[0];m.position.z=q[1];g.camino=null;return;}}
 for(let r=.25;r<=8;r+=.25)for(let k=0;k<16;k++){const x=m.position.x+Math.cos(k*Math.PI/8)*r,z=m.position.z+Math.sin(k*Math.PI/8)*r;
  if(!bloqueoGuardia(x,z,y)){m.position.x=x;m.position.z=z;g.camino=null;return;}}
}
// Ruta alrededor de obstáculos (cuadrícula de 0.5 m) cuando no hay línea recta libre
function buscarCamino(x0,z0,x1,z1,y){
 const n=mapa(),c=.5,a=n.ancho/2,L=n.largo/2,nx=Math.ceil(n.ancho/c),nz=Math.ceil(n.largo/c),f=y>=ALT?1:0;
 if(!mallaGuardia[f])mallaGuardia[f]=new Uint8Array(nx*nz);
 const M=mallaGuardia[f],ix=x=>Math.min(nx-1,Math.max(0,Math.floor((x+a)/c))),iz=z=>Math.min(nz-1,Math.max(0,Math.floor((z+L)/c)));
 const libre=(i,j)=>{const k=j*nx+i;if(!M[k])M[k]=bloqueoGuardia(i*c+c/2-a,j*c+c/2-L,y)?2:1;return M[k]===1;};
 const s=iz(z0)*nx+ix(x0),t=iz(z1)*nx+ix(x1),padre=new Int32Array(nx*nz).fill(-1),cola=[s];padre[s]=s;let h=0;
 while(h<cola.length&&padre[t]<0){
  const k=cola[h++],i=k%nx,j=(k-i)/nx;
  for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
   if(!di&&!dj)continue;const p=i+di,q=j+dj;if(p<0||q<0||p>=nx||q>=nz)continue;
   const k2=q*nx+p;if(padre[k2]>=0)continue;if(k2!==t&&!libre(p,q))continue;
   if(di&&dj&&(!libre(i+di,j)||!libre(i,j+dj)))continue;
   padre[k2]=k;cola.push(k2);
  }
 }
 if(padre[t]<0)return null;
 const pts=[];for(let k=t;k!==s;k=padre[k])pts.push([(k%nx)*c+c/2-a,Math.floor(k/nx)*c+c/2-L]);
 pts.reverse();
 const out=[];let cur=[x0,z0],i=0;
 while(i<pts.length){let mejor=i;for(let j=Math.min(pts.length-1,i+40);j>i;j--)if(rutaLibre(cur[0],cur[1],pts[j][0],pts[j][1],y)){mejor=j;break;}out.push(pts[mejor]);cur=pts[mejor];i=mejor+1;}
 out.push([x1,z1]);return out;
}
function moverGuardias(delta){
 if(!jugador)return;
 for(const g of guardias){
  const m=g.modelo,p=jugador.modelo.position,y=m.position.y;
  const d=Math.hypot(p.x-m.position.x,p.z-m.position.z);
  const visible=Math.abs(alturaSalto-y)<.7&&d<mapa().alcance+alertas*1.5&&rutaLibre(m.position.x,m.position.z,p.x,p.z,y);
  if(g.aro){g.aro.material.opacity=visible?.5:.2;g.aro.scale.setScalar((mapa().alcance+alertas*1.5)/mapa().alcance);}
  if(visible&&d<1.15){terminarJuego(false,'Un guardia te atrapó.');return;}
  if(bloqueoGuardia(m.position.x,m.position.z,y))liberarGuardia(g,y,false);   // sacarlo si quedó dentro de una pared
  let objetivo;
  if(visible){objetivo=[p.x,p.z];g.camino=null;g.parado=0;}
  else{
   objetivo=g.recorrido[g.punto];
   if(Math.hypot(objetivo[0]-m.position.x,objetivo[1]-m.position.z)<.3){g.punto=(g.punto+1)%g.recorrido.length;objetivo=g.recorrido[g.punto];g.camino=null;}
   if(!rutaLibre(m.position.x,m.position.z,objetivo[0],objetivo[1],y)){
    if(!g.camino||!g.camino.length)g.camino=buscarCamino(m.position.x,m.position.z,objetivo[0],objetivo[1],y);
    if(g.camino&&g.camino.length){
     if(Math.hypot(g.camino[0][0]-m.position.x,g.camino[0][1]-m.position.z)<.35)g.camino.shift();
     if(g.camino.length)objetivo=g.camino[0];
    }else{liberarGuardia(g,y,true);continue;}   // sin ruta posible: vuelve a su punto de patrulla
   }else g.camino=null;
  }
  const dx=objetivo[0]-m.position.x,dz=objetivo[1]-m.position.z,l=Math.hypot(dx,dz);if(l<.05)continue;
  const paso=Math.min(l,delta*Math.min([3.2,3.6,4][nivelActual],g.velocidad*(1+alertas*.22)*(visible?1.25:1)));
  const nx=m.position.x+dx/l*paso,nz=m.position.z+dz/l*paso;let movio=true;
  if(!bloqueoGuardia(nx,nz,y)){m.position.x=nx;m.position.z=nz;}
  else if(Math.abs(dx)>.05&&!bloqueoGuardia(nx,m.position.z,y))m.position.x=nx;       // desliza por la pared
  else if(Math.abs(dz)>.05&&!bloqueoGuardia(m.position.x,nz,y))m.position.z=nz;
  else movio=false;
  if(movio)m.rotation.y=Math.atan2(dx,dz);
  // detector de atasco
  if(!visible){
   g.parado=movio?0:(g.parado||0)+delta;
   if(g.parado>1){g.camino=null;g.punto=(g.punto+1)%g.recorrido.length;}
   if(g.parado>2.5){liberarGuardia(g,y,true);g.parado=0;}
  }
 }
}
async function crearBonos(){
 const modelos=await Promise.all(['moneda.glb','velocidad.glb','TIEMPO.glb'].map(cargarModelo));
 for(let i=0;i<[12,15,18][nivelActual];i++){const tipo=i%5===4?1:i%7===6?2:0, base=(i%2)*ALT,z=centroSala(i%mapa().salas)+4;let x=null;for(const candidato of [3,-3,6,-6,10,-10,0,13,-13])if(!bloqueoGuardia(candidato,z,base)&&!bonos.some(b=>b.base===base&&Math.hypot(b.obj.position.x-candidato,b.obj.position.z-z)<2)){x=candidato;break;}
 if(x===null)continue;
 const obj=modeloAjustado(modelos[tipo],.65,.65,.65);apoyarModelo(obj,x,base,z);escena.add(obj);bonos.push({obj,tipo,base});}
}
function revisarBonos(){for(let i=bonos.length-1;i>=0;i--){const b=bonos[i],p=b.obj.position;b.obj.rotation.y+=.05;if(Math.abs(alturaSalto-b.base)<.8&&Math.hypot(jugador.modelo.position.x-p.x,jugador.modelo.position.z-p.z)<1){escena.remove(b.obj);bonos.splice(i,1);if(b.tipo===2){tiempo+=30;mensaje.textContent="¡Tiempo extra! +30 segundos";}else if(b.tipo===1){nitroHasta=8;mensaje.textContent='¡Nitro! 8 segundos';}else{monedas++;mensaje.textContent='+100 puntos';}sonido();}}}
function revisarLlaves() {
    if (!jugador) return;

    for (let i = objetos.length - 1; i >= 0; i--) {
        const llave = objetos[i];
        llave.rotation.y += 0.025;

        if (Math.hypot(jugador.modelo.position.x-llave.position.x, jugador.modelo.position.z-llave.position.z, alturaSalto+.7-llave.position.y) < 1.05) {
            escena.remove(llave);
            objetos.splice(i, 1);
            llaves++; sonido();
            mensaje.textContent = "¡Llave recogida!";
            actualizarHUD();
        }
    }

    if (llaves === 3 && !diamante) {
        mensaje.textContent = "Llaves completas. Ahora recoge el diamante azul.";
        puerta.material.color.set(0x25c878);
    }

    if (joya) {
        joya.rotation.y += 0.025;
        // El diamante permanece apoyado en el piso.
        if (llaves === 3 && Math.hypot(jugador.modelo.position.x-joya.position.x,alturaSalto-joya.position.y,jugador.modelo.position.z-joya.position.z) < 1.5) {
            diamante = true; sonido();
            escena.remove(joya);
            joya = null;
            diamanteTexto.textContent = "Sí";
            mensaje.textContent = "¡Tienes el diamante! Llega a la salida verde.";
        }
    }
}

function revisarLaseres() {
    if (!jugador) return;
    for(const laser of laseres){
        const p=jugador.modelo.position.clone().sub(laser.position).applyAxisAngle(new THREE.Vector3(0,1,0),-laser.rotation.y);
        const pies = alturaSalto;
        const cabeza = pies + (agachado ? .95 : 1.75);
        const toca = laser.position.y >= pies-.04 && laser.position.y <= cabeza+.04 && Math.abs(p.x)<laser.userData.largo/2+.2 && Math.abs(p.z)<.32;
        if(toca&&!laser.userData.activado) alerta();
        laser.userData.activado=toca;
    }
    for(const foco of escaneos){const u=foco.userData, destino=u.x+Math.sin(performance.now()*(.001+nivelActual*.00025)+u.fase)*3;
 const libre=x=>!bloqueoGuardia(x,u.z,u.base)&&!bloqueoGuardia(x-u.radio,u.z,u.base)&&!bloqueoGuardia(x+u.radio,u.z,u.base);
 foco.visible=libre(destino); if(foco.visible)foco.position.x=destino; const toca=foco.visible&&Math.abs(alturaSalto-foco.userData.base)<.8 && Math.hypot(jugador.modelo.position.x-foco.position.x,jugador.modelo.position.z-foco.position.z)<foco.userData.radio; if(toca&&!foco.userData.activado) alerta(); foco.userData.activado=toca;}
    hud.classList.toggle('alarma',performance.now()<alarmaHasta);
    if(performance.now()<alarmaHasta) mensaje.textContent='¡ALARMA! Guardias en búsqueda intensificada';
}

function revisarSalida() {
    if (!jugador) return;

    const distancia = jugador.modelo.position.distanceTo(new THREE.Vector3(0, 0, salidaZ()));
    if (distancia < 1.7 && alturaSalto<.5) {
        if (llaves === 3 && diamante) {
            terminarJuego(true, "Conseguiste escapar con el diamante.");
        } else if (llaves < 3) {
            mensaje.textContent = "Necesitas recoger las 3 llaves antes de salir.";
        } else {
            mensaje.textContent = "Primero recoge el diamante azul.";
        }
    }
}

function terminarJuego(gano, texto) {
    if (estado !== "jugando") return;

    estado = gano ? "victoria" : "derrota";
    if(document.pointerLockElement) document.exitPointerLock();
    pantallaFinal.classList.remove("oculto");
    tituloFinal.textContent = gano ? "¡Misión completada!" : "¡Misión fallida!";
    textoFinal.textContent = nombreJugador + ", " + texto;

    if (gano && nivelActual < 2) {
        siguienteNivel.classList.remove("oculto");
    } else {
        siguienteNivel.classList.add("oculto");
    }
    hud.classList.add("oculto");
}

function actualizarCamara(delta) {
    if(!jugador) return;
    camara.position.copy(jugador.modelo.position);
    let bob=0; if(velMov>0&&enSuelo){faseBob+=delta*velMov*1.6;bob=Math.sin(faseBob)*.028*(agachado?.5:1);}
    jugador.modelo.position.y=alturaSalto;
    camara.position.y=alturaSalto+(agachado?.85:1.65)+bob;
    if(sacudida>0){sacudida=Math.max(0,sacudida-delta);camara.position.x+=(Math.random()-.5)*.16*sacudida;camara.position.y+=(Math.random()-.5)*.16*sacudida;}
    camara.rotation.order='YXZ'; camara.rotation.set(inclinacion,giro,0);
}

const minimapa=document.createElement('canvas'); minimapa.id='minimapa'; minimapa.width=220; minimapa.height=220; hud.appendChild(minimapa);
const ctxMapa=minimapa.getContext('2d');
function dibujarMapa(){
 if(!jugador)return;
 const c=ctxMapa, n=mapa(), escala=190/Math.max(n.largo,n.ancho);
 const X=x=>110+x*escala,Z=z=>110+z*escala;
 c.clearRect(0,0,220,220); c.fillStyle='#101820';c.fillRect(0,0,220,220);
 c.fillStyle='#344451';c.fillRect(X(-n.ancho/2),Z(-n.largo/2),n.ancho*escala,n.largo*escala);
 c.fillStyle='#aab5bf';for(const p of [...paredes,...plataformas].filter(p=>!p.losa && ((p.base??0)>=ALT)===!!pisoActual()))c.fillRect(X(p.x-p.ancho/2),Z(p.z-p.fondo/2),Math.max(1,p.ancho*escala),Math.max(1,p.fondo*escala));
 c.strokeStyle='#ff4545';c.lineWidth=1;for(const l of laseres.filter(l=>Math.floor(l.position.y/ALT)===pisoActual())){const h=l.userData.largo/2,cs=Math.cos(l.rotation.y)*h,sn=Math.sin(l.rotation.y)*h;c.beginPath();c.moveTo(X(l.position.x-cs),Z(l.position.z+sn));c.lineTo(X(l.position.x+cs),Z(l.position.z-sn));c.stroke();}
 function punto(x,z,color,r){c.fillStyle=color;c.beginPath();c.arc(X(x),Z(z),r,0,Math.PI*2);c.fill();}
 for(const o of objetos.filter(o=>Math.abs(o.position.y-pisoActual()*ALT)<1))punto(o.position.x,o.position.z,'#f2c14e',3);
 for(const g of guardias.filter(g=>Math.abs(g.modelo.position.y-pisoActual()*ALT)<1))punto(g.modelo.position.x,g.modelo.position.z,'#ff5555',3);
 for(const t of trampas.filter(t=>Math.abs(t.base-pisoActual()*ALT)<1))punto(t.x,t.z,'#ff9a2a',2.5);
 for(const b of bonos.filter(b=>b.base===pisoActual()*ALT))punto(b.obj.position.x,b.obj.position.z,b.tipo===2?"#70baff":b.tipo===1?"#54ffba":"#ffb52a",2);
 if(joya&&pisoActual())punto(joya.position.x,joya.position.z,'#55dfff',3);
 c.fillStyle='white';c.font='12px Arial';c.fillText('Piso '+(pisoActual()+1),82,18);if(!pisoActual())punto(0,salidaZ(),'#42e98b',3);punto(jugador.modelo.position.x,jugador.modelo.position.z,'#ffffff',4);
}
function animar() {
    requestAnimationFrame(animar);
    const delta = Math.min(reloj.getDelta(), 0.05);

    if (estado === "jugando") {
        tiempo -= delta;
        nitroHasta=Math.max(0,nitroHasta-delta);
        if (tiempo <= 0) {
            tiempo = 0;
            terminarJuego(false, "Se acabó el tiempo de la misión.");
        }

        moverJugador(delta);
        moverGuardias(delta);
        revisarLlaves();
        revisarBonos();
        revisarLaseres();
        revisarCamaras();
        revisarTrampas();
        revisarSalida();
        actualizarCamara(delta);
        actualizarHUD();
        dibujarMapa();
        seguirSol(); actualizarSombrasPiso(); actualizarLucesSala(); animarAmbiente(delta); pasos(delta); actualizarPista();

        for (let i = 0; i < mezcladores.length; i++) {
            mezcladores[i].update(delta);
        }
    }

    actualizarAmbiente();
    if(estado === "jugando") moverHumo();
    renderizador.render(escena, camara);
}

const registro=document.getElementById("registroJugador");
const introduccion=document.getElementById("introduccion");
const seleccion=document.getElementById("seleccionNivel");
registro.addEventListener("submit",evento=>{
    evento.preventDefault();
    nombreJugador=document.getElementById("nombreJugador").value.trim();
    if(!nombreJugador)return;
    document.getElementById("saludoJugador").textContent="Hola, "+nombreJugador+". El atraco ha comenzado.";
    registro.classList.add("oculto");
    introduccion.classList.remove("oculto");
});
document.getElementById("verTutorial").addEventListener("click",()=>{
    introduccion.classList.add("oculto");
    seleccion.classList.remove("oculto");
});
document.getElementById("cambiarNombre").addEventListener("click",()=>{
    seleccion.classList.add("oculto");
    registro.classList.remove("oculto");
});
document.querySelectorAll(".btn-nivel").forEach(function (boton) {
    boton.addEventListener("click", function () {
        iniciarNivel(Number(boton.dataset.nivel));
    });
});

document.getElementById("continuar").addEventListener("click", function () {
    estado = "jugando";
    capturarMouse();
    pantallaPausa.classList.add("oculto");
    hud.classList.remove("oculto");
    reloj.getDelta();
});

document.getElementById("volverMenu").addEventListener("click", volverAlMenu);
document.getElementById("menuFinal").addEventListener("click", volverAlMenu);

document.getElementById("reintentar").addEventListener("click", function () {
    iniciarNivel(nivelActual);
});

siguienteNivel.addEventListener("click", function () {
    iniciarNivel(nivelActual + 1);
});

function volverAlMenu() {
    estado = "menu";
    if(document.pointerLockElement) document.exitPointerLock();
    pantallaFinal.classList.add("oculto");
    pantallaPausa.classList.add("oculto");
    hud.classList.add("oculto");
    pantallaInicio.classList.remove("oculto");
    limpiarEscena();
}

document.getElementById("juego").addEventListener("keydown", function (evento) {
    teclas[evento.key.length===1?evento.key.toLowerCase():evento.key] = true;
});

window.addEventListener("keydown", function (evento) {
    teclas[evento.key.length===1?evento.key.toLowerCase():evento.key] = true;

    if(estado==="jugando" && ["c","C","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(evento.key)) evento.preventDefault();
    if (evento.code === "Space" && estado === "jugando") {
        evento.preventDefault();
        if (!evento.repeat && enSuelo && !agachado) velocidadSalto = 5.8;
    }
    if (evento.key === "Escape") {
        if (estado === "jugando") {
            estado = "pausa";
            if(document.pointerLockElement) document.exitPointerLock();
            pantallaPausa.classList.remove("oculto");
            hud.classList.add("oculto");
        } else if (estado === "pausa") {
            estado = "jugando";
            pantallaPausa.classList.add("oculto");
            hud.classList.remove("oculto");
            reloj.getDelta();
        }
    }

    if(evento.code==="KeyE" && estado==="jugando" && jugador){const p=jugador.modelo.position;const e=exhibicionCercana(4);if(e){mensaje.textContent="Exhibición: "+e.nombre+(e.texto?" — "+e.texto:"");sonido();}}
    if (evento.code === "KeyC" && estado === "jugando") {
        agachado = true;
    }
});

window.addEventListener("keyup", function (evento) {
    teclas[evento.key.length===1?evento.key.toLowerCase():evento.key] = false;
    if (evento.code === "KeyC") {
        agachado = false;
    }
});

window.addEventListener("blur", function () {
    agachado = false;
    for (const tecla in teclas) {
        teclas[tecla] = false;
    }
});

window.addEventListener("resize", function () {
    camara.aspect = window.innerWidth / window.innerHeight;
    camara.updateProjectionMatrix();
    renderizador.setSize(window.innerWidth, window.innerHeight);
});

document.addEventListener('pointerlockchange',()=>{
    if(!document.pointerLockElement && estado==='jugando') {estado='pausa'; pantallaPausa.classList.remove('oculto'); hud.classList.add('oculto'); for(const k in teclas) teclas[k]=false; agachado=false;}
});
animar();

window.addEventListener('wheel', evento=>{
 if(estado!=='jugando') return; evento.preventDefault();
 camara.fov=THREE.MathUtils.clamp(camara.fov+Math.sign(evento.deltaY)*4,35,85);
 camara.updateProjectionMatrix();
},{passive:false});

const tienda=document.getElementById('pantallaTienda');
function actualizarTienda(){const saldo=monedas*100-gastado;document.getElementById('saldoTienda').textContent=saldo;for(const b of tienda.querySelectorAll('[data-compra]'))b.disabled=saldo<150;}
function abrirTienda(){if(estado!=='jugando'&&estado!=='pausa')return;estado='tienda';if(document.pointerLockElement)document.exitPointerLock();pantallaPausa.classList.add('oculto');hud.classList.remove('oculto');for(const k in teclas)teclas[k]=false;agachado=false;actualizarTienda();tienda.classList.remove('oculto');}
function cerrarTienda(){if(estado!=='tienda')return;tienda.classList.add('oculto');estado='jugando';capturarMouse();reloj.getDelta();}
document.getElementById('carrito').addEventListener('click',abrirTienda);
document.getElementById('tiendaPausa').addEventListener('click',abrirTienda);
document.getElementById('cerrarTienda').addEventListener('click',cerrarTienda);
for(const b of tienda.querySelectorAll('[data-compra]'))b.addEventListener('click',()=>{if(estado!=='tienda'||monedas*100-gastado<150)return;gastado+=150;if(b.dataset.compra==='nitro'){nitroHasta=8;mensaje.textContent='¡Nitro comprado! 8 segundos';}else{tiempo+=30;mensaje.textContent='¡Tiempo extra! +30 segundos';}actualizarHUD();actualizarTienda();});
window.addEventListener('keydown',e=>{if(e.code==='KeyB'&&!e.repeat){if(estado==='tienda')cerrarTienda();else if(estado==='jugando'||estado==='pausa')abrirTienda();}});

// =====================================================================
//  GRÁFICOS NUEVOS: piso de madera, sombras, luces, arte en paredes, obstáculos
// =====================================================================
function azar(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function lienzo(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return [c,c.getContext('2d')];}
const hexCss=c=>'#'+new THREE.Color(c).getHexString();
function texDe(c,aniso=8){const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=aniso;return marcar(t);}

// UVs de una caja a escala real (eu/ev = metros que cubre una repetición de la textura)
function uvCaja(geo,w,h,d,eu,ev=eu){
    const uv=geo.attributes.uv, esc=[[d/eu,h/ev],[d/eu,h/ev],[w/eu,d/ev],[w/eu,d/ev],[w/eu,h/ev],[w/eu,h/ev]];
    for(let f=0;f<6;f++)for(let k=0;k<4;k++){const i=f*4+k;uv.setXY(i,uv.getX(i)*esc[f][0],uv.getY(i)*esc[f][1]);}
    uv.needsUpdate=true;return geo;
}
// Cara superior con la orientación de UV que usan los GLB (para el piso de madera)
function uvPiso(geo,w,d,E){
    const uv=geo.attributes.uv;
    for(let i=8;i<12;i++)uv.setXY(i,uv.getX(i)*w/E,(1-uv.getY(i))*d/E);
    uv.needsUpdate=true;return geo;
}

function texturaPared(hex){
    const W=512,H=512,[c,g]=lienzo(W,H), base=new THREE.Color(hex);
    const claro=base.clone().lerp(new THREE.Color(0xffffff),.10), osc=base.clone().multiplyScalar(.5);
    const zoc=Math.round(H/4.5*1.05);
    const gr=g.createLinearGradient(0,0,0,H);gr.addColorStop(0,hexCss(base.clone().multiplyScalar(.9)));gr.addColorStop(1,hexCss(claro));
    g.fillStyle=gr;g.fillRect(0,0,W,H);
    for(let i=0;i<2500;i++){const x=Math.random()*W,y=Math.random()*(H-zoc),s=1+Math.random()*3;g.fillStyle=Math.random()<.5?'rgba(255,255,255,.035)':'rgba(0,0,0,.04)';for(const dx of [-W,0,W])g.fillRect(x+dx,y,s,s);}
    g.fillStyle=hexCss(osc);g.fillRect(0,H-zoc,W,zoc);
    for(let x=0;x<W;x+=128){g.fillStyle='rgba(0,0,0,.28)';g.fillRect(x,H-zoc,3,zoc);g.strokeStyle='rgba(255,255,255,.10)';g.strokeRect(x+14,H-zoc+14,100,zoc-28);}
    g.fillStyle='#c9a44c';g.fillRect(0,H-zoc-5,W,5);g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,H-zoc,W,4);
    g.fillStyle='rgba(0,0,0,.45)';g.fillRect(0,H-9,W,9);
    g.fillStyle=hexCss(claro.clone().lerp(new THREE.Color(0xffffff),.25));g.fillRect(0,0,W,16);g.fillStyle='rgba(0,0,0,.3)';g.fillRect(0,16,W,5);
    return texDe(c);
}
function texturaMarmol(hex){
    const [c,g]=lienzo(256,256);
    g.fillStyle=hexCss(new THREE.Color(hex).lerp(new THREE.Color(0xf1ede4),.7));g.fillRect(0,0,256,256);
    for(let i=0;i<10;i++){g.beginPath();let x=Math.random()*256,y=Math.random()*256;g.moveTo(x,y);for(let k=0;k<12;k++){x+=(Math.random()-.5)*60;y+=(Math.random()-.2)*40;g.lineTo(x,y);}g.strokeStyle=Math.random()<.2?'rgba(190,150,70,.35)':'rgba(70,75,85,.18)';g.lineWidth=.8+Math.random()*2;g.stroke();}
    for(let i=0;i<1500;i++){g.fillStyle='rgba(0,0,0,.04)';g.fillRect(Math.random()*256,Math.random()*256,2,2);}
    return texDe(c);
}
function texturaCaja(){
    const [c,g]=lienzo(256,256);
    for(let y=0;y<256;y+=43){g.fillStyle=(y/43)%2?'#8c5f2e':'#a5763e';g.fillRect(0,y,256,43);g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,y,256,2);}
    for(let i=0;i<260;i++){g.fillStyle='rgba(60,30,10,.15)';g.fillRect(Math.random()*256,Math.random()*256,10+Math.random()*50,1);}
    g.strokeStyle='#5a3a1a';g.lineWidth=16;g.strokeRect(8,8,240,240);g.lineWidth=14;g.beginPath();g.moveTo(14,14);g.lineTo(242,242);g.stroke();
    g.fillStyle='#2b2b2b';for(const [x,y] of [[10,10],[246,10],[10,246],[246,246]]){g.beginPath();g.arc(x,y,5,0,7);g.fill();}
    return texDe(c);
}
function texturaAlfombra(hex,borde){
    const [c,g]=lienzo(256,256), bo=hexCss(borde);
    g.fillStyle=hexCss(hex);g.fillRect(0,0,256,256);
    g.fillStyle=bo;g.fillRect(14,0,6,256);g.fillRect(236,0,6,256);g.fillRect(30,0,2,256);g.fillRect(224,0,2,256);
    g.strokeStyle=bo;g.lineWidth=3;
    g.beginPath();g.moveTo(128,20);g.lineTo(200,128);g.lineTo(128,236);g.lineTo(56,128);g.closePath();g.stroke();
    g.beginPath();g.moveTo(128,70);g.lineTo(166,128);g.lineTo(128,186);g.lineTo(90,128);g.closePath();g.stroke();
    for(let i=0;i<3000;i++){g.fillStyle=Math.random()<.5?'rgba(255,255,255,.04)':'rgba(0,0,0,.06)';g.fillRect(Math.random()*256,Math.random()*256,2,2);}
    return texDe(c);
}
function texturaMaderaProcedural(){
    const [c,g]=lienzo(512,512),N=8;
    for(let i=0;i<N;i++){const x=i*512/N,w=512/N;g.fillStyle=`hsl(26,55%,${36+Math.random()*12}%)`;g.fillRect(x,0,w,512);
        for(let k=0;k<90;k++){g.fillStyle=`rgba(40,20,5,${.05+Math.random()*.1})`;g.fillRect(x+Math.random()*w,Math.random()*512,1+Math.random()*2,20+Math.random()*120);}
        g.fillStyle='rgba(0,0,0,.45)';g.fillRect(x,0,2,512);}
    return texDe(c);
}
function texturaRadial(){
    const [c,g]=lienzo(128,128),gr=g.createRadialGradient(64,64,0,64,64,64);
    gr.addColorStop(0,'rgba(255,225,170,1)');gr.addColorStop(.5,'rgba(255,210,140,.35)');gr.addColorStop(1,'rgba(255,200,120,0)');
    g.fillStyle=gr;g.fillRect(0,0,128,128);return texDe(c);
}
function texturaHaz(){
    const [c,g]=lienzo(8,128),gr=g.createLinearGradient(0,0,0,128);
    gr.addColorStop(0,'rgba(255,235,190,.9)');gr.addColorStop(1,'rgba(255,235,190,0)');
    g.fillStyle=gr;g.fillRect(0,0,8,128);return texDe(c);
}
function texturaPlaca(texto){
    const [c,g]=lienzo(512,128);
    g.fillStyle='#2b2118';g.fillRect(0,0,512,128);g.strokeStyle='#d4a64a';g.lineWidth=6;g.strokeRect(6,6,500,116);
    g.fillStyle='#f0cf86';g.font='bold 40px Arial';g.textAlign='center';g.fillText(texto,256,78);
    return texDe(c);
}

// Carga el piso de madera del GLB y crea los materiales compartidos del nivel
async function prepararMateriales(){
    const n=mapa(), A=ACABADOS[nivelActual], aniso=Math.min(8,renderizador.capabilities.getMaxAnisotropy());
    let mapaM=null,normal=null,rugosa=null;
    try{
        const glb=await cargarModelo('piso_madera.glb');
        glb.scene.traverse(o=>{if(o.isMesh&&!mapaM){const m=o.material;mapaM=m.map;normal=m.normalMap;rugosa=m.roughnessMap;}});
    }catch(e){console.log('piso_madera.glb no disponible: se usa madera procedural',e);}
    if(!mapaM)mapaM=texturaMaderaProcedural();
    for(const t of [mapaM,normal,rugosa])if(t){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=aniso;}
    mats={};
    mats.piso=marcar(new THREE.MeshStandardMaterial({map:mapaM,normalMap:normal||null,normalScale:new THREE.Vector2(.9,.9),roughnessMap:rugosa||null,roughness:rugosa?1:.42,metalness:0,color:new THREE.Color(0xffffff).lerp(new THREE.Color(n.piso),A.tinte),envMapIntensity:1.2}));
    mats.pared=marcar(new THREE.MeshStandardMaterial({map:texturaPared(n.color),roughness:.85}));
    mats.bloque=marcar(new THREE.MeshStandardMaterial({map:texturaMarmol(n.color),roughness:.35,metalness:.05}));
    mats.escalon=mats.bloque;
    mats.techo=marcar(new THREE.MeshStandardMaterial({color:0xcfc8ba,roughness:.95}));
    mats.losa=[mats.techo,mats.techo,mats.piso,mats.techo,mats.techo,mats.techo];
    mats.caja=marcar(new THREE.MeshStandardMaterial({map:texturaCaja(),roughness:.8}));
    mats.madera=marcar(new THREE.MeshStandardMaterial({color:0x5b3a22,roughness:.55}));
    mats.tablero=marcar(new THREE.MeshStandardMaterial({color:0x2a1a10,roughness:.6}));
    mats.dorado=marcar(new THREE.MeshStandardMaterial({color:0xd4a64a,metalness:.9,roughness:.28}));
    mats.terciopelo=marcar(new THREE.MeshStandardMaterial({color:0x8a1020,roughness:.85}));
    mats.vidrio=marcar(new THREE.MeshStandardMaterial({color:0xcfe8ff,transparent:true,opacity:.16,roughness:.05,metalness:.1,envMapIntensity:1.6,depthWrite:false}));
    mats.texRadial=texturaRadial();mats.texHaz=texturaHaz();
}

function crearPisoMadera(){
    const {ancho,largo,salas}=mapa(),E=3.2,ls=largo/salas;
    for(let i=0;i<salas;i++){
        const g=marcar(new THREE.PlaneGeometry(ancho,ls)),uv=g.attributes.uv;
        for(let k=0;k<uv.count;k++){const u=uv.getX(k),v=uv.getY(k);
            if(i%2)uv.setXY(k,(1-v)*ls/E,(1-u)*ancho/E);else uv.setXY(k,u*ancho/E,(1-v)*ls/E);}
        const s=new THREE.Mesh(g,mats.piso);s.rotation.x=-Math.PI/2;s.position.set(0,0,centroSala(i));s.receiveShadow=true;escena.add(s);
        if(i<salas-1){const u=new THREE.Mesh(new THREE.BoxGeometry(ancho,.02,.22),mats.dorado);u.position.set(0,.011,largo/2-(i+1)*ls);u.receiveShadow=true;escena.add(u);}
    }
}
function crearAlfombra(){
    const {largo}=mapa(),A=ACABADOS[nivelActual],z1=largo/2-.8,z2=-largo/2+4.2,L=z1-z2;
    const t=texturaAlfombra(A.alfombra,A.borde),g=marcar(new THREE.PlaneGeometry(4.2,L)),uv=g.attributes.uv;
    for(let k=0;k<uv.count;k++)uv.setXY(k,uv.getX(k),uv.getY(k)*L/4.2);
    const m=new THREE.Mesh(g,marcar(new THREE.MeshStandardMaterial({map:t,roughness:.95})));
    m.rotation.x=-Math.PI/2;m.position.set(0,.018,(z1+z2)/2);m.receiveShadow=true;escena.add(m);
}

// ---------- Luces y sombras ----------
function crearLuces(){
    escena.add(new THREE.HemisphereLight(0xdcecff,0x4a3a2c,GRAFICOS.hemisferio));
    sol=new THREE.DirectionalLight(0xfff0dc,GRAFICOS.sol);
    sol.castShadow=true;sol.shadow.mapSize.set(GRAFICOS.sombras,GRAFICOS.sombras);
    const R=GRAFICOS.radioSombra,c=sol.shadow.camera;c.left=-R;c.right=R;c.top=R;c.bottom=-R;c.near=1;c.far=90;c.updateProjectionMatrix();
    sol.shadow.bias=-.0005;sol.shadow.normalBias=.035;
    sol.position.copy(DIR_SOL).multiplyScalar(45);
    escena.add(sol,sol.target);
}
// El "sol" sigue al jugador: sombras nítidas en toda la zona visible sin gastar memoria en todo el museo
function seguirSol(){
    if(!sol||!jugador)return;
    const p=jugador.modelo.position;
    _t.set(p.x,pisoActual()*ALT+1.5,p.z);
    _r.crossVectors(_ejeY,DIR_SOL).normalize();_u.crossVectors(DIR_SOL,_r).normalize();
    const texel=GRAFICOS.radioSombra*2/GRAFICOS.sombras,a=_t.dot(_r),b=_t.dot(_u);
    _t.addScaledVector(_r,Math.round(a/texel)*texel-a).addScaledVector(_u,Math.round(b/texel)*texel-b);
    sol.target.position.copy(_t);sol.target.updateMatrixWorld();
    sol.position.copy(_t).addScaledVector(DIR_SOL,45);
}
// Solo proyectan sombra los objetos del piso donde está el jugador (evita sombras "fantasma" a través de la losa)
function etiquetarSombras(){
    casters=[];escena.updateMatrixWorld(true);const caja=new THREE.Box3();
    escena.traverse(o=>{if(o.isMesh&&o.castShadow&&!o.userData.jugador){caja.setFromObject(o);o.userData.piso=(caja.min.y+caja.max.y)/2>=ALT-.2?1:0;casters.push(o);}});
    sombrasPiso=-1;
}
function actualizarSombrasPiso(){
    const f=pisoActual();if(f===sombrasPiso)return;sombrasPiso=f;
    for(const o of casters)o.castShadow=o.userData.piso===f;
}
function luzSala(x,y,z){const l=new THREE.PointLight(0xffe1ad,65,32);l.position.set(x,y,z);escena.add(l);lucesSala.push({luz:l,base:65*GRAFICOS.luzSala,d:0});}
// Solo las luces más cercanas están encendidas: mismo aspecto, mucho menos costo por píxel
function actualizarLucesSala(){
    if(!jugador||!lucesSala.length||(contLuces++)%4)return;
    const p=jugador.modelo.position,py=alturaSalto+1.6;
    for(const l of lucesSala)l.d=Math.hypot(p.x-l.luz.position.x,py-l.luz.position.y,p.z-l.luz.position.z);
    lucesSala.sort((a,b)=>a.d-b.d);
    lucesSala.forEach((l,i)=>{l.luz.visible=i<GRAFICOS.lucesActivas;l.luz.intensity=l.base*THREE.MathUtils.clamp((44-l.d)/14,0,1);});
}
function activarSombras(obj,maxTris=150000){
    let tris=0;obj.traverse(o=>{if(o.isMesh)tris+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;});
    obj.traverse(o=>{if(o.isMesh){o.castShadow=tris<=maxTris;o.receiveShadow=true;}});
}
// El jugador no se ve en primera persona, pero su sombra sí se proyecta en el piso
function soloSombra(obj){
    const inv=m=>{const c=m.clone();c.colorWrite=false;c.depthWrite=false;return c;};
    obj.traverse(o=>{if(!o.isMesh)return;o.material=Array.isArray(o.material)?o.material.map(inv):inv(o.material);o.castShadow=true;o.receiveShadow=false;o.frustumCulled=false;o.userData.jugador=true;});
}
function protegerRecursos(gltf){gltf.scene.traverse(o=>{if(o.isMesh){recursosGLB.add(o.geometry);for(const m of [].concat(o.material))recursosGLB.add(m);}});}
function liberarEscena(){
    escena.traverse(o=>{
        if(o.isSprite)return;
        if(o.geometry&&!recursosGLB.has(o.geometry))o.geometry.dispose();
        if(o.material)for(const m of [].concat(o.material))if(!recursosGLB.has(m))m.dispose();
    });
    for(const d of desechables)if(d.dispose)d.dispose();
    desechables.length=0;
}

// ---------- Ambiente: haces de luz, polvo, brillo de las obras ----------
function ambienteVisual(){
    try{
        crearConosCamaras();
        const n=mapa(),a=n.ancho,lamp=[];
        for(let i=0;i<n.salas;i++){const z=centroSala(i);for(const x of (i===0?[-a/3,a/3]:[-a/3,0,a/3]))lamp.push([x,4.42,z]);lamp.push([0,ALT+4.4,z]);}
        const geo=marcar(new THREE.CylinderGeometry(.18,1.5,4.3,18,1,true));
        const mat=marcar(new THREE.MeshBasicMaterial({map:mats.texHaz,transparent:true,opacity:.11,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
        for(const [x,y,z] of lamp){const h=new THREE.Mesh(geo,mat);h.position.set(x,y-2.15,z);escena.add(h);}
        const N=160,pos=new Float32Array(N*3);
        for(let i=0;i<N;i++){pos[i*3]=(Math.random()-.5)*24;pos[i*3+1]=Math.random()*4.2;pos[i*3+2]=(Math.random()-.5)*24;}
        const g=marcar(new THREE.BufferGeometry());g.setAttribute('position',new THREE.BufferAttribute(pos,3));
        polvo=new THREE.Points(g,marcar(new THREE.PointsMaterial({size:.07,map:mats.texRadial,color:0xffe6b0,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false})));
        polvo.frustumCulled=false;escena.add(polvo);
    }catch(e){console.log('ambienteVisual',e);}
}
// Cono de visión de las cámaras: muestra hacia dónde miran y se enciende en rojo cuando te detectan
function crearConosCamaras(){
    const R=6+nivelActual,A=.35,N=14,hc=3.05,arc=[];
    for(let i=0;i<=N;i++){const a=-A+2*A*i/N;arc.push([Math.cos(a)*R,Math.sin(a)*R]);}
    const lat=[],suelo=[];
    for(let i=0;i<N;i++){
        lat.push(0,hc,0,arc[i][0],0,arc[i][1],arc[i+1][0],0,arc[i+1][1]);
        suelo.push(0,0,0,arc[i][0],0,arc[i][1],arc[i+1][0],0,arc[i+1][1]);
    }
    const lados=[0,hc,0,0,0,0,arc[0][0],0,arc[0][1],0,hc,0,0,0,0,arc[N][0],0,arc[N][1]];
    const rayos=[0,hc,0,arc[0][0],0,arc[0][1],0,hc,0,arc[N][0],0,arc[N][1],0,hc,0,arc[N/2][0],0,arc[N/2][1]];
    const mk=a=>{const g=marcar(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(a,3));return g;};
    const gCortina=mk(lat.concat(lados)),gSuelo=mk(suelo),gRayos=mk(rayos);
    for(const c of camarasSeguridad){
        const bas={color:0xff5a2a,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide};
        const mC=new THREE.MeshBasicMaterial({...bas,opacity:.10}),mS=new THREE.MeshBasicMaterial({...bas,opacity:.22}),mL=new THREE.LineBasicMaterial({color:0xff3a2a,transparent:true,opacity:.7});
        const g=new THREE.Group();g.position.set(c.x,c.y+.03,c.z);
        g.add(new THREE.Mesh(gCortina,mC),new THREE.Mesh(gSuelo,mS),new THREE.LineSegments(gRayos,mL));
        escena.add(g);c.cono=g;c.mats=[mC,mS,mL];
    }
}
function animarAmbiente(delta){
    const tt=performance.now()*.001;
    for(const c of camarasSeguridad){
        if(!c.cono)continue;const b=Math.sin(tt+c.fase)*.7,k=c.activado?1:0;
        c.cono.rotation.y=-b;if(c.modelo)c.modelo.rotation.y=-Math.PI/2-b;
        for(const m of c.mats.slice(0,2))m.color.setHex(k?0xff0000:0xff5a2a);
        c.mats[0].opacity=.10+.35*k;c.mats[1].opacity=.22+.4*k;c.mats[2].opacity=.7+.3*k;
    }
    for(const l of laseres)if(l.userData.giro)l.rotation.y+=l.userData.giro*delta;
    for(const g of giratorios)g.rotation.y+=delta*.8;
    if(!jugador)return;
    const p=jugador.modelo.position,t=performance.now()/1000;
    for(const f of focosArte){const k=THREE.MathUtils.clamp(1-Math.hypot(p.x-f.x,p.z-f.z)/11,0,1);f.mat.opacity=f.base*(.3+.7*k);}
    if(polvo){
        const a=polvo.geometry.attributes.position,cy=pisoActual()*ALT;
        for(let i=0;i<a.count;i++){
            let x=a.getX(i)+Math.sin(t*.4+i)*.12*delta,y=a.getY(i)+Math.sin(t*.3+i*1.7)*.06*delta,z=a.getZ(i)+Math.cos(t*.35+i)*.12*delta;
            const dx=x-(p.x-0),dz=z-p.z;
            if(dx>12)x-=24;else if(dx<-12)x+=24;if(dz>12)z-=24;else if(dz<-12)z+=24;
            a.setXYZ(i,x,y,z);
        }
        a.needsUpdate=true;polvo.position.set(0,cy,0);
        // las partículas están en coordenadas relativas al mundo: se recentran en el jugador al envolver
    }
}
function sonidoPaso(){
    if(!audio)return;
    if(!bufRuido){const n=audio.sampleRate*.12|0;bufRuido=audio.createBuffer(1,n,audio.sampleRate);const d=bufRuido.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3);}
    const t=audio.currentTime,s=audio.createBufferSource(),f=audio.createBiquadFilter(),g=audio.createGain(),o=audio.createOscillator(),og=audio.createGain();
    s.buffer=bufRuido;f.type='lowpass';f.frequency.value=(pisoActual()?330:260)+Math.random()*80;
    g.gain.value=agachado?.05:(teclas['Shift']?.18:.12);s.connect(f);f.connect(g);g.connect(audio.destination);s.start(t);
    o.frequency.setValueAtTime(110,t);o.frequency.exponentialRampToValueAtTime(55,t+.08);og.gain.setValueAtTime(agachado?.03:.1,t);og.gain.exponentialRampToValueAtTime(.001,t+.1);
    o.connect(og);og.connect(audio.destination);o.start(t);o.stop(t+.12);
}
function pasos(delta){
    if(!audio||velMov<=0||!enSuelo){return;}
    distPaso+=velMov*delta;
    if(distPaso>=(agachado?1.6:2.1)){distPaso=0;sonidoPaso();}
}
function exhibicionCercana(r){
    if(!jugador)return null;const p=jugador.modelo.position;let mejor=null,md=r;
    for(const e of exhibiciones){if(Math.abs(e.y-alturaSalto)>=1.5)continue;const d=Math.hypot(e.x-p.x,e.z-p.z);if(d<md){md=d;mejor=e;}}
    return mejor;
}
function actualizarPista(){
    const e=exhibicionCercana(3.2),txt=e?'[E] Observar: '+e.nombre:'';
    if(pista.textContent!==txt)pista.textContent=txt;
    pista.classList.toggle('visible',!!e);
}

// ---------- Arte de pared: espadas y cuadros ----------
function componentesMalla(pos,idx){
    const nv=pos.count,padre=new Int32Array(nv);for(let i=0;i<nv;i++)padre[i]=i;
    const raiz=i=>{while(padre[i]!==i){padre[i]=padre[padre[i]];i=padre[i];}return i;};
    const unir=(a,b)=>{a=raiz(a);b=raiz(b);if(a!==b)padre[b]=a;};
    const vistos=new Map();
    for(let i=0;i<nv;i++){const k=Math.round(pos.getX(i)*500)+'_'+Math.round(pos.getY(i)*500)+'_'+Math.round(pos.getZ(i)*500);const o=vistos.get(k);if(o===undefined)vistos.set(k,i);else unir(o,i);}
    for(let t=0;t<idx.length;t+=3){unir(idx[t],idx[t+1]);unir(idx[t],idx[t+2]);}
    const grupos=new Map();
    for(let t=0;t<idx.length;t+=3){
        const r=raiz(idx[t]);let g=grupos.get(r);
        if(!g){g={tris:[],min:[1e9,1e9,1e9],max:[-1e9,-1e9,-1e9]};grupos.set(r,g);}
        g.tris.push(idx[t],idx[t+1],idx[t+2]);
        for(let k=0;k<3;k++){const v=idx[t+k],p=[pos.getX(v),pos.getY(v),pos.getZ(v)];for(let e=0;e<3;e++){if(p[e]<g.min[e])g.min[e]=p[e];if(p[e]>g.max[e])g.max[e]=p[e];}}
    }
    return [...grupos.values()];
}
function intervalosLibres(z0,z1,reservas,minimo){
    const r=reservas.filter(a=>a[1]>z0&&a[0]<z1).map(a=>[Math.max(a[0],z0),Math.min(a[1],z1)]).sort((a,b)=>a[0]-b[0]);
    const libres=[];let cur=z0;
    for(const [a,b] of r){if(a-cur>=minimo)libres.push([cur,a]);cur=Math.max(cur,b);}
    if(z1-cur>=minimo)libres.push([cur,z1]);
    return libres;
}
// Separa el pack de cuadros en marcos individuales (comparten buffers, no se duplica memoria)
function extraerMarcos(gltf){
    if(arteCache.marcos)return arteCache.marcos;
    const lista=[];gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(m=>{
        if(!m.isMesh||!m.geometry.index)return;
        const g0=m.geometry,mat=m.material.clone();mat.transparent=false;mat.alphaTest=.5;mat.depthWrite=true;recursosGLB.add(mat);
        for(const c of componentesMalla(g0.attributes.position,g0.index.array)){
            const box=new THREE.Box3();
            for(let i=0;i<8;i++)box.expandByPoint(new THREE.Vector3(i&1?c.max[0]:c.min[0],i&2?c.max[1]:c.min[1],i&4?c.max[2]:c.min[2]).applyMatrix4(m.matrixWorld));
            const t=box.getSize(new THREE.Vector3());
            if(c.tris.length/3<80||t.z>.12||t.x<.7||t.y<.7||box.min.y<.5)continue;
            const geo=new THREE.BufferGeometry();for(const k in g0.attributes)geo.setAttribute(k,g0.attributes[k]);
            geo.setIndex(new THREE.BufferAttribute(g0.index.array instanceof Uint16Array?new Uint16Array(c.tris):new Uint32Array(c.tris),1));
            geo.boundingBox=new THREE.Box3(new THREE.Vector3(...c.min),new THREE.Vector3(...c.max));
            geo.boundingSphere=geo.boundingBox.getBoundingSphere(new THREE.Sphere());recursosGLB.add(geo);
            lista.push({geo,mat,mw:m.matrixWorld.clone(),ancho:t.x,alto:t.y,cx:(box.min.x+box.max.x)/2,cy:(box.min.y+box.max.y)/2,zmin:box.min.z});
        }
    });
    arteCache.marcos=lista;return lista;
}
function instanciaMarco(d,esc){
    const g=new THREE.Group(),m=new THREE.Mesh(d.geo,d.mat);
    d.mw.decompose(m.position,m.quaternion,m.scale);
    m.position.x-=d.cx;m.position.y-=d.cy;m.position.z-=d.zmin;m.receiveShadow=true;
    g.add(m);g.scale.setScalar(esc);return g;
}
function lamparaCuadro(grupo,ancho,yArriba){
    const b=new THREE.Mesh(new THREE.BoxGeometry(ancho*.55,.045,.09),mats.dorado);b.position.set(0,yArriba,.17);b.castShadow=true;
    const brazo=new THREE.Mesh(new THREE.BoxGeometry(.03,.03,.17),mats.dorado);brazo.position.set(0,yArriba,.085);
    const tira=new THREE.Mesh(new THREE.PlaneGeometry(ancho*.5,.03),new THREE.MeshBasicMaterial({color:0xfff2cc}));tira.rotation.x=Math.PI/2;tira.position.set(0,yArriba-.026,.17);
    grupo.add(b,brazo,tira);
}
const NOMBRES_GALERIA=[['Retratos de la colección Vidal','Óleos y fotografías de una familia de coleccionistas.'],['Escenas de interior','Pinturas de penumbra y misterio, siglo XIX.'],['Paisajes del norte','Hielo y niebla: expediciones polares.'],['Estudios técnicos','Planos y dibujos de máquinas antiguas.']];
async function crearArtePared(){
    try{
        const esp=await cargarModelo('spadas.glb').catch(()=>null),pak=await cargarModelo('pak_cuadros.glb').catch(()=>null);
        if(!esp&&!pak)return;
        const marcos=pak?extraerMarcos(pak).slice():[];
        const n=mapa(),a=n.ancho/2,L=n.largo/2,ls=n.largo/n.salas,rnd=azar(4100+nivelActual*57);
        for(let i=marcos.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[marcos[i],marcos[j]]=[marcos[j],marcos[i]];}
        let im=0,contador=0;
        const hacerEspadas=()=>{
            const alto=2.8,g=new THREE.Group(),m=esp.scene.clone(true);m.updateMatrixWorld(true);
            const b=new THREE.Box3().setFromObject(m),t=b.getSize(new THREE.Vector3()),c=b.getCenter(new THREE.Vector3()),e=alto/t.y;
            m.scale.setScalar(e);m.position.set(-c.x*e,-c.y*e,-b.min.z*e+.07);activarSombras(m);g.add(m);
            const w=t.x*e,tab=new THREE.Mesh(new THREE.BoxGeometry(w+.9,alto+.7,.06),mats.tablero);tab.position.z=.03;tab.receiveShadow=true;g.add(tab);
            const pl=new THREE.Mesh(new THREE.PlaneGeometry(1.8,.45),marcar(new THREE.MeshStandardMaterial({map:texturaPlaca('ESPADONES RÚNICOS'),roughness:.4,metalness:.4})));pl.position.set(0,-(alto/2+.5),.07);g.add(pl);
            lamparaCuadro(g,w+.9,alto/2+.52);
            return {grupo:g,ancho:w+.9,alto:alto+1.2,nombre:'Espadones rúnicos',texto:'Tres hojas de forja antigua con inscripciones. Prohibido tocar.'};
        };
        const hacerGaleria=maxAncho=>{
            if(!marcos.length)return null;
            const items=[],esc=.85,sep=.38;let w=0,alto=0;
            for(let t=0;t<marcos.length&&items.length<3;t++){
                const d=marcos[im%marcos.length],dw=d.ancho*esc;
                if(dw>maxAncho&&!items.length){im++;continue;}
                if(items.length&&w+sep+dw>maxAncho)break;
                items.push(d);w+=(items.length>1?sep:0)+dw;alto=Math.max(alto,d.alto*esc);im++;
            }
            if(!items.length)return null;
            const g=new THREE.Group();let x=-w/2;
            for(const d of items){const m=instanciaMarco(d,esc);x+=d.ancho*esc/2;m.position.set(x,0,.012);g.add(m);x+=d.ancho*esc/2+sep;}
            lamparaCuadro(g,w,alto/2+.3);
            const nm=NOMBRES_GALERIA[(contador++)%NOMBRES_GALERIA.length];
            return {grupo:g,ancho:w,alto:alto+.6,nombre:nm[0],texto:nm[1]};
        };
        // muro: {eje:'z'|'x', fijo, nx, nz}. 'pos' es la coordenada a lo largo del muro
        const colocar=(it,pos,base,muro,yc)=>{
            const g=it.grupo,x=muro.eje==='z'?muro.fijo+muro.nx*.012:pos,z=muro.eje==='z'?pos:muro.fijo+muro.nz*.012;
            g.position.set(x,base+yc,z);g.rotation.y=Math.atan2(muro.nx,muro.nz);escena.add(g);
            const w=new THREE.Mesh(new THREE.PlaneGeometry(it.ancho+1.4,it.alto+.8),new THREE.MeshBasicMaterial({map:mats.texRadial,transparent:true,opacity:.3,blending:THREE.AdditiveBlending,depthWrite:false}));
            w.position.z=.018;g.add(w);desechables.push(w.material);
            focosArte.push({mat:w.material,base:.55,x,z});
            exhibiciones.push({x,z,y:base,nombre:it.nombre,texto:it.texto});
        };
        const llenar=(libres,muro,base,sel)=>{
            for(const [z0,z1] of libres){
                let cur=z0+.9;
                while(cur<z1-2.4){
                    const resta=z1-cur-.9,usaEsp=esp&&resta>=4.8&&(sel+Math.floor(cur/7))%3===0;
                    const it=usaEsp?hacerEspadas():hacerGaleria(Math.min(7.2,resta));
                    if(!it||it.ancho>resta+.2)break;
                    colocar(it,cur+it.ancho/2,base,muro,usaEsp?2.4:2.35);cur+=it.ancho+2.6;
                }
            }
        };
        for(let piso=0;piso<2;piso++){
            const base=piso*ALT;
            for(const lado of [-1,1]){
                const xf=lado*(a-.3),res=[];
                for(let i=0;i<n.salas;i++){const zc=centroSala(i);res.push(base===0?[zc-.1,zc+4.1]:[zc-5.1,zc-.9]);if(lado<0){res.push([zc-2.4,zc+2.4]);res.push([zc-3.9,zc-2.1]);}}
                for(let i=0;i<n.salas-1;i++){const zp=L-(i+1)*ls;res.push([zp-.95,zp+.95]);}
                for(const p of paredes){if((p.base??0)!==base||p.fondo>=n.largo*.8||p.ancho>=n.ancho*.8)continue;
                    const f0=Math.min(xf,xf-lado*1.4),f1=Math.max(xf,xf-lado*1.4);
                    if(p.x+p.ancho/2>f0&&p.x-p.ancho/2<f1)res.push([p.z-p.fondo/2-.5,p.z+p.fondo/2+.5]);}
                llenar(intervalosLibres(-L+1.5,L-1.5,res,3.6),{eje:'z',fijo:xf,nx:-lado,nz:0},base,piso*2+(lado>0?1:0));
            }
            for(const fin of [-1,1]){
                const zf=fin*(L-.3),res=[];
                if(base===0&&fin<0)res.push([-3.4,3.4]);
                for(const p of paredes){if((p.base??0)!==base||p.ancho>=n.ancho*.8)continue;
                    const f0=Math.min(zf,zf-fin*1.4),f1=Math.max(zf,zf-fin*1.4);
                    if(p.z+p.fondo/2>f0&&p.z-p.fondo/2<f1)res.push([p.x-p.ancho/2-.5,p.x+p.ancho/2+.5]);}
                llenar(intervalosLibres(-a+1.5,a-1.5,res,3.6),{eje:'x',fijo:zf,nx:0,nz:-fin},base,piso+fin+3);
            }
        }
    }catch(e){console.log('No se pudo crear el arte de pared',e);}
}

function revisarTrampas(){
    if(!jugador)return;
    const now=performance.now()*.001,p=jugador.modelo.position;
    for(const t of trampas){
        const ciclo=(now+t.fase)%4, aviso=ciclo>=2&&ciclo<3, arriba=ciclo>=3;
        t.picos.scale.y+=((arriba?1:.04)-t.picos.scale.y)*.35;
        t.placa.material.color.setHex(arriba?0xff1111:aviso?(Math.floor(now*8)%2?0xffcc00:0x553300):0x3a2f22);
        t.placa.material.emissive.setHex(arriba?0x660000:aviso?0x442200:0x000000);
        if(arriba&&Math.abs(alturaSalto-t.base)<.45&&Math.abs(p.x-t.x)<1.05&&Math.abs(p.z-t.z)<1.05)alerta();
    }
}

// ---------- Obstáculos extra ----------
function libreObstaculo(x,z,r,base,lista){
    const n=mapa(),a=n.ancho/2,L=n.largo/2,piso=base>=ALT-.5;
    if(Math.abs(x)>a-4)return false;
    if(Math.abs(x)<5.5&&Math.abs(z-(L-11))<11)return false;
    if(piso===false&&Math.hypot(x,z-salidaZ())<7)return false;
    if(Math.hypot(x,z-centroSala(n.salas-1))<5)return false;
    for(const [kx,kz] of llavesMapa())if(Math.hypot(x-kx,z-kz)<6)return false;
    for(let i=0;i<n.salas-1;i++)if(Math.abs(z-(L-(i+1)*n.largo/n.salas))<r+3.2)return false;
    for(const p of paredes)if((p.base??0)===base&&Math.abs(x-p.x)<p.ancho/2+r+1.5&&Math.abs(z-p.z)<p.fondo/2+r+1.5)return false;
    for(const p of plataformas)if(!p.losa&&((p.base??0)>=ALT-.5)===piso&&Math.abs(x-p.x)<p.ancho/2+r+1.2&&Math.abs(z-p.z)<p.fondo/2+r+1.2)return false;
    for(const o of lista)if(Math.hypot(x-o.x,z-o.z)<o.r+r+3)return false;
    return true;
}
function cajaPlat(x,yBase,z,w,h,d,mat,eu,baseSuelo){
    const m=new THREE.Mesh(uvCaja(new THREE.BoxGeometry(w,h,d),w,h,d,eu),mat);
    m.position.set(x,yBase+h/2,z);m.castShadow=m.receiveShadow=true;escena.add(m);
    plataformas.push({x,z,ancho:w,fondo:d,alto:yBase+h,base:baseSuelo});return m;
}
function malla(geo,mat,x,y,z,sombra=true){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=sombra;escena.add(m);return m;}
async function crearObstaculosExtra(){
    try{
        const n=mapa(),a=n.ancho/2,ls=n.largo/n.salas,rnd=azar(777+nivelActual*101);
        const joyaGLB=await cargarModelo('joya.glb').catch(()=>null);
        const tipos=[['caja','pinchos','banco','cordon','vitrina','laser'],['caja','pinchos','laser','banco','cordon','vitrina','pinchos','laser'],['laser','pinchos','caja','laser','vitrina','pinchos','cordon','banco','laser','pinchos']][nivelActual];
        const cuota=[4,6,8][nivelActual],RAD={caja:1.5,banco:1.6,cordon:2.2,vitrina:1.3,laser:2.7,pinchos:2},puestos=[[],[]];
        const geoPoste=marcar(new THREE.CylinderGeometry(.045,.05,.95,10)),geoBase=marcar(new THREE.CylinderGeometry(.2,.22,.04,14));
        const geoPico=marcar(new THREE.ConeGeometry(.13,.6,8)),matPico=marcar(new THREE.MeshStandardMaterial({color:0xd8dde2,metalness:.8,roughness:.25,emissive:0x330000}));
        let k=0;
        for(let piso=0;piso<2;piso++){
            const base=piso*ALT;
            for(let i=0;i<n.salas;i++){
                const zc=centroSala(i);let hechos=0;
                for(let intento=0;intento<140&&hechos<cuota;intento++){
                    const tipo=tipos[(k+hechos)%tipos.length],r=RAD[tipo];
                    const x=(rnd()*2-1)*(a-4),z=zc+(rnd()*2-1)*(ls/2-4);
                    if(!libreObstaculo(x,z,r,base,puestos[piso]))continue;
                    if(tipo==='caja'){
                        const w=1.15+rnd()*.3,h=.9;cajaPlat(x,base,z,w,h,w,mats.caja,1.2,base);
                        if(rnd()<.55){const w2=w*.72;cajaPlat(x+(rnd()-.5)*.15,base+h,z+(rnd()-.5)*.15,w2,.8,w2,mats.caja,1.2,base);}
                    }else if(tipo==='banco'){
                        const along=rnd()<.5,w=along?2.6:.8,d=along?.8:2.6,off=(along?w:d)/2-.3;
                        malla(new THREE.BoxGeometry(w,.1,d),mats.madera,x,base+.43,z);
                        for(const s of [-1,1])malla(new THREE.BoxGeometry(along?.35:.7,.38,along?.7:.35),mats.bloque,x+(along?s*off:0),base+.19,z+(along?0:s*off));
                        plataformas.push({x,z,ancho:w,fondo:d,alto:base+.48,base});
                    }else if(tipo==='cordon'){
                        const hor=rnd()<.5,len=3.6;
                        for(let p=0;p<3;p++){const px=x+(hor?(p-1)*1.8:0),pz=z+(hor?0:(p-1)*1.8);
                            malla(geoPoste,mats.dorado,px,base+.475,pz);malla(geoBase,mats.dorado,px,base+.02,pz);}
                        for(const s of [-.9,.9]){const cu=malla(new THREE.CylinderGeometry(.025,.025,1.8,8),mats.terciopelo,hor?x+s:x,base+.8,hor?z:z+s,false);if(hor)cu.rotation.z=Math.PI/2;else cu.rotation.x=Math.PI/2;}
                        paredes.push({x,z,ancho:hor?len:.2,fondo:hor?.2:len,alto:base+.95,base});
                    }else if(tipo==='pinchos'){
                        // Trampa de pinchos: placa naranja parpadea (aviso) y luego salen los pinchos. ¡Salta o corre!
                        const placa=malla(new THREE.BoxGeometry(2.1,.06,2.1),marcar(new THREE.MeshStandardMaterial({color:0x3a2f22,roughness:.6,metalness:.4})),x,base+.03,z,false);
                        placa.receiveShadow=true;
                        const picos=new THREE.Group();picos.position.set(x,base+.06,z);picos.scale.y=.04;
                        for(let pa=-1;pa<=1;pa++)for(let pb=-1;pb<=1;pb++){const c=new THREE.Mesh(geoPico,matPico);c.position.set(pa*.6,.3,pb*.6);picos.add(c);}
                        escena.add(picos);
                        trampas.push({x,z,base,fase:rnd()*4,placa,picos});
                    }else if(tipo==='vitrina'){
                        malla(new THREE.BoxGeometry(1.8,.9,1.8),mats.bloque,x,base+.45,z);
                        const cr=new THREE.Mesh(new THREE.BoxGeometry(1.6,1.1,1.6),mats.vidrio);cr.position.set(x,base+1.45,z);cr.renderOrder=2;escena.add(cr);
                        const ar=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.6,1.1,1.6)),new THREE.LineBasicMaterial({color:0xf0c870}));ar.position.copy(cr.position);escena.add(ar);
                        if(joyaGLB){const j=modeloAjustado(joyaGLB,.7,.7,.7);apoyarModelo(j,x,base+.95,z);escena.add(j);giratorios.push(j);}
                        paredes.push({x,z,ancho:1.9,fondo:1.9,alto:base+2,base});
                        exhibiciones.push({x,z,y:base,nombre:'Vitrina de joyas',texto:'Piezas recuperadas del tesoro imperial.'});
                    }else{
                        const y=base+(rnd()<.5?.3:1.25),half=2.4;
                        malla(new THREE.CylinderGeometry(.12,.16,y-base+.25,12),mats.dorado,x,base+(y-base+.25)/2,z);
                        const beam=new THREE.Mesh(new THREE.BoxGeometry(half*2,.035,.035),new THREE.MeshBasicMaterial({color:0xff2222}));
                        beam.position.set(x,y,z);beam.rotation.y=rnd()*6.28;beam.userData.largo=half*2;beam.userData.giro=(rnd()<.5?-1:1)*(.55+.2*nivelActual);
                        beam.add(new THREE.Mesh(new THREE.BoxGeometry(half*2,.12,.12),new THREE.MeshBasicMaterial({color:0xff3322,transparent:true,opacity:.25,blending:THREE.AdditiveBlending,depthWrite:false})));
                        for(const s of [-1,1]){const e=new THREE.Mesh(new THREE.BoxGeometry(.15,.18,.18),new THREE.MeshStandardMaterial({color:0x8b1616}));e.position.x=s*half;beam.add(e);}
                        escena.add(beam);laseres.push(beam);
                        paredes.push({x,z,ancho:.6,fondo:.6,alto:y+.3,base});
                    }
                    puestos[piso].push({x,z,r});hechos++;
                }
                k++;
            }
        }
    }catch(e){console.log('No se pudieron crear obstáculos extra',e);}
}
