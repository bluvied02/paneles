// Recorre el local en 3D. Lo carga tienda.html solo cuando alguien entra a
// "Recorre el local": la tienda normal no baja nada de esto.
//
// El salon copia el local real de la foto que paso el dueño: piso de madera,
// techo oscuro con spots, botellas en la pared izquierda, gondola larga al
// medio con un exhibidor adelante, exhibidor y racks redondos a la derecha,
// la caja, y al fondo la fila de heladeras con el freezer.
//
// Los productos son botellas, latas, bolsas y cajas (una sola pieza 3D por
// forma, repetida: anda en celulares comunes). El frente de cada uno sale de
// una hoja grande ("atlas") con su nombre en el color de la categoria, o su
// foto si tiene (las fotos se piden de a poco, primero las de lo que esta
// cerca). El precio va en el borde del estante, como en el local.
//
// Arrastrar = mirar; tocar el piso = caminar; tocar un producto = acercarse y
// elegirlo (la tienda muestra el boton de agregar).
//
// Para que ande en cualquier celular: la calidad se elige segun el equipo, la
// definicion baja sola si va lento, no dibuja nada mientras no cambia nada (ni
// con la pestaña oculta) y, si el celular pierde el 3D, avisa a la tienda
// (alFallar) para que muestre las gondolas en 2D.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js'

const OJO = 1.55
const N = 32 // atlas de 32 x 32 frentes (hasta 1024 productos distintos)

// Formas: ancho, alto, profundidad (metros).
const FORMAS = {
  botella: [0.085, 0.3, 0.085],
  lata: [0.066, 0.122, 0.066],
  bolsa: [0.15, 0.21, 0.06],
  caja: [0.12, 0.17, 0.05],
  chico: [0.075, 0.075, 0.03],
  pote: [0.11, 0.085, 0.11]
}

const normal = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const azar = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) } return ((h >>> 0) % 1000) / 1000 }

function zonaDe (p) {
  const n = normal(p.categoria + ' ' + p.subrubro)
  if (/helad|congelad|hielo/.test(n)) return 'freezer'
  if (/vino|fernet|aperitiv|vodka|whisk|\bgin\b|licor|trago|espumant|\bron\b|champ|sidra/.test(n)) return 'licores'
  if (/sobre|polvo/.test(n)) return 'almacen'
  if (/gaseos|bebida|agua|soda|energiz|isoton|cerveza|lacte|leche|yogur|jugo/.test(n)) return 'heladeras'
  if (/snack|papas|palito|chizito|mani\b|copetin/.test(n)) return 'snacks'
  if (/galletit|galleta|bizcoch|budin|tostad/.test(n)) return 'galletitas'
  if (/golosin|caramel|chicle|chupet|chupaleta|bombon|chocolat|alfajor|turron|oblea|pastilla|gomita/.test(n)) return 'golosinas'
  return 'almacen'
}
function formaDe (p, zona) {
  const n = normal(p.nombre)
  if (zona === 'freezer') return 'pote'
  if (zona === 'licores') return 'botella'
  if (zona === 'heladeras') return /lata|laton|473|354|269|310|energiz|speed|monster/.test(n + normal(p.categoria)) ? 'lata' : 'botella'
  if (zona === 'snacks') return 'bolsa'
  if (zona === 'golosinas') return /alfajor|chocolate|tableta|block/.test(n) ? 'caja' : 'chico'
  return 'caja'
}

// Que tan fuerte es el equipo: de eso salen la definicion y el tamaño de las texturas.
function elegirCalidad () {
  const tactil = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  const mem = navigator.deviceMemory || 4
  const nucleos = navigator.hardwareConcurrency || 4
  if (mem <= 2 || nucleos <= 2) return { nombre: 'baja', px: 1, suave: false, celda: 64, fotos: 3 }
  if (tactil || mem <= 4) return { nombre: 'media', px: 1.5, suave: true, celda: 64, fotos: 4 }
  return { nombre: 'alta', px: 2, suave: true, celda: 96, fotos: 6 }
}

export function montar (caja, op) {
  const calidad = elegirCalidad()
  const marca = Object.assign({ azul: '#0b4fd6', acento: '#ffd60a' }, op.marca || {})
  const ancho0 = Math.max(1, caja.clientWidth)
  const alto0 = Math.max(1, caja.clientHeight)
  const render = new THREE.WebGLRenderer({ antialias: calidad.suave, powerPreference: 'high-performance' })
  const maxTex = render.capabilities.maxTextureSize || 2048
  const CELDA = N * calidad.celda <= maxTex ? calidad.celda : 64
  let px = Math.min(calidad.px, window.devicePixelRatio || 1)
  render.setPixelRatio(px)
  render.setSize(ancho0, alto0)
  const lienzoGL = render.domElement
  lienzoGL.setAttribute('tabindex', '0')
  lienzoGL.setAttribute('role', 'application')
  lienzoGL.setAttribute('aria-label', 'El local en 3D. Con las flechas del teclado caminás y girás. Los productos también están en la vista 2D.')
  caja.replaceChildren(lienzoGL)
  const escena = new THREE.Scene()
  escena.background = new THREE.Color('#1b1512')
  escena.fog = new THREE.Fog('#1b1512', 11, 30)
  const camara = new THREE.PerspectiveCamera(68, ancho0 / alto0, 0.05, 60)
  camara.rotation.order = 'YXZ'
  escena.add(new THREE.HemisphereLight('#fff6e6', '#5d4630', 1.55))
  const sol = new THREE.DirectionalLight('#fff1d6', 1.0)
  sol.position.set(1.5, 6, 3)
  escena.add(sol)

  const texturas = [] // para soltarlas al salir
  function lienzo (w, h, dibujar) {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    dibujar(c.getContext('2d'), w, h)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = Math.min(4, render.capabilities.getMaxAnisotropy())
    texturas.push(t)
    return t
  }
  function texturaMadera (base, oscuro, tablas, repetirX, repetirY) {
    const t = lienzo(512, 512, (g, w, h) => {
      const ancho = w / tablas
      for (let i = 0; i < tablas; i++) {
        const v = 0.85 + azar('t' + i + base) * 0.3
        g.fillStyle = `rgb(${base[0] * v | 0},${base[1] * v | 0},${base[2] * v | 0})`
        g.fillRect(i * ancho, 0, ancho, h)
        for (let k = 0; k < 14; k++) { // vetas
          g.strokeStyle = 'rgba(0,0,0,.06)'
          g.beginPath()
          const x = i * ancho + azar(i + 'v' + k + base) * ancho
          g.moveTo(x, 0); g.bezierCurveTo(x + 6, h / 3, x - 6, h * 2 / 3, x + 3, h); g.stroke()
        }
        g.fillStyle = oscuro
        g.fillRect(i * ancho, 0, 2, h)
        const corte = azar(i + 'c' + base) * h
        g.fillRect(i * ancho, corte, ancho, 2)
      }
    })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repetirX, repetirY)
    return t
  }
  // Cartel con letras: fondo, color del texto y (si se pide) una linea de acento abajo.
  function cartel (texto, fondo, color, acento) {
    const t = lienzo(512, 128, (g, w, h) => {
      g.fillStyle = fondo; g.fillRect(0, 0, w, h)
      if (acento) { g.fillStyle = acento; g.fillRect(0, h - 12, w, 12) }
      g.fillStyle = color
      g.font = '900 54px system-ui, sans-serif'
      g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(texto, w / 2, h / 2 + (acento ? -3 : 3), w - 30)
    })
    return new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: t }))
  }

  const mat = (c) => new THREE.MeshLambertMaterial({ color: c })
  const basico = (c, extra) => new THREE.MeshBasicMaterial(Object.assign({ color: c }, extra || {}))
  const negro = mat('#222326')
  const gris = mat('#3a3d44')
  const caja3 = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); escena.add(o); return o }

  // ---------- El salon ----------
  const W = 7; const L = 16; const H = 3.7
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshLambertMaterial({ map: texturaMadera([184, 140, 96], 'rgba(60,35,15,.55)', 8, 3, 7) }))
  piso.rotation.x = -Math.PI / 2
  piso.position.set(0, 0, -L / 2)
  escena.add(piso)
  const techo = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshLambertMaterial({ map: texturaMadera([92, 60, 36], 'rgba(20,10,5,.7)', 10, 2, 6) }))
  techo.rotation.x = Math.PI / 2
  techo.position.set(0, H, -L / 2)
  escena.add(techo)
  const pared = mat('#d4c4a0')
  caja3(0.1, H, L, pared, -W / 2, H / 2, -L / 2)
  caja3(0.1, H, L, pared, W / 2, H / 2, -L / 2)
  caja3(W, H, 0.1, pared, 0, H / 2, -L)
  // Frente con la puerta de madera.
  const madera = mat('#5a3b22')
  caja3(2.6, H, 0.1, pared, -2.2, H / 2, 0.05)
  caja3(2.6, H, 0.1, pared, 2.2, H / 2, 0.05)
  caja3(1.8, 0.8, 0.1, pared, 0, H - 0.4, 0.05)
  caja3(0.1, 2.9, 0.12, madera, -0.9, 1.45, 0.02)
  caja3(0.1, 2.9, 0.12, madera, 0.9, 1.45, 0.02)
  // La marca en el salon: una franja de su color con la linea de acento en lo alto
  // de las paredes, y el zocalo oscuro abajo.
  const franja = basico(marca.azul)
  const linea = basico(marca.acento)
  for (const x of [-W / 2 + 0.056, W / 2 - 0.056]) {
    caja3(0.012, 0.34, L, franja, x, H - 0.55, -L / 2)
    caja3(0.014, 0.035, L, linea, x, H - 0.74, -L / 2)
    caja3(0.02, 0.12, L, gris, x, 0.06, -L / 2)
  }
  caja3(W, 0.34, 0.012, franja, 0, H - 0.55, -L + 0.056)
  caja3(W, 0.035, 0.014, linea, 0, H - 0.74, -L + 0.057)
  // Felpudo de la entrada.
  const felpudo = cartel('BIENVENIDOS', marca.azul, '#ffffff', marca.acento)
  felpudo.scale.set(1.0, 1.5, 1)
  felpudo.rotation.x = -Math.PI / 2
  felpudo.position.set(-0.7, 0.006, -2.1)
  escena.add(felpudo)
  // Vigas, rieles negros y spots del techo.
  const viga = mat('#3d2716')
  for (let z = -0.8; z > -L; z -= 1.15) caja3(W, 0.16, 0.12, viga, 0, H - 0.08, z)
  const spots = [] // [x, z] de cada luz, para los charcos de luz del piso
  const luzSpot = basico('#fffbe8')
  const discoSpot = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14)
  const cantSpots = 2 * Math.ceil((L - 1.7) / 1.15)
  const mallaSpots = new THREE.InstancedMesh(discoSpot, luzSpot, cantSpots)
  const m4 = new THREE.Matrix4()
  let is = 0
  for (const x of [-1.2, 1.4]) {
    caja3(0.05, 0.05, L - 1, negro, x, H - 0.2, -L / 2)
    for (let z = -1.2; z > -L + 0.5 && is < cantSpots; z -= 1.15) { m4.makeTranslation(x, H - 0.25, z); mallaSpots.setMatrixAt(is++, m4); spots.push([x, z]) }
  }
  mallaSpots.count = is
  escena.add(mallaSpots)

  // ---------- Muebles ----------
  // Cada nivel es un estante donde se acomodan productos: desde, direccion (a lo
  // largo), largo, altura, frente (hacia donde miran) y profundidad.
  const niveles = {} // zona -> [nivel]
  const sumar = (zona, n) => (niveles[zona] = niveles[zona] || []).push(n)
  const v = (x, y, z) => new THREE.Vector3(x, y, z)
  const huellas = [] // [x, z, ancho, largo] de cada mueble, para su sombra en el piso
  const borde = basico('#fff3c4')

  // Estanteria contra la pared (negra, con borde de luz), mirando hacia +x o -x.
  function estanteria (zona, x, z0, z1, alto, cant, cara) {
    const largo = Math.abs(z1 - z0)
    const zc = (z0 + z1) / 2
    const prof = 0.34
    const xb = x - cara * prof / 2
    caja3(0.03, alto, largo, negro, xb - cara * prof / 2, alto / 2, zc)
    for (const zz of [z0, z1]) caja3(prof, alto, 0.04, negro, xb, alto / 2, zz)
    const paso = (alto - 0.15) / cant
    for (let i = 0; i < cant; i++) {
      const y = 0.12 + i * paso
      caja3(prof, 0.025, largo, negro, xb, y, zc)
      sumar(zona, { desde: v(x - cara * 0.1, y + 0.013, z0 - Math.sign(z1 - z0) * -0.04), dir: v(0, 0, Math.sign(z1 - z0)), largo: largo - 0.08, frente: v(cara, 0, 0), alto: paso - 0.04, borde: 0.1 })
    }
    caja3(0.03, 0.03, largo, borde, x - cara * 0.03, alto + 0.02, zc)
    huellas.push([xb, zc, prof + 0.3, largo + 0.2])
  }
  // Gondola doble del medio, con cabecera del color de la marca.
  function gondola (x, z0, z1, alto, cant) {
    const largo = Math.abs(z1 - z0)
    const zc = (z0 + z1) / 2
    caja3(0.04, alto, largo, negro, x, alto / 2, zc)
    caja3(0.9, 0.1, largo, negro, x, 0.05, zc)
    for (const zz of [z0, z1]) caja3(0.9, alto, 0.04, negro, x, alto / 2, zz)
    caja3(0.92, 0.09, largo + 0.06, franja, x, alto + 0.045, zc)
    const paso = (alto - 0.12) / cant
    for (let i = 0; i < cant; i++) {
      const y = 0.12 + i * paso
      caja3(0.84, 0.025, largo, negro, x, y, zc)
      sumar('gondolaEste', { desde: v(x + 0.3, y + 0.013, z0 - 0.04), dir: v(0, 0, -1), largo: largo - 0.08, frente: v(1, 0, 0), alto: paso - 0.04, borde: 0.12 })
      sumar('gondolaOeste', { desde: v(x - 0.3, y + 0.013, z1 + 0.04), dir: v(0, 0, 1), largo: largo - 0.08, frente: v(-1, 0, 0), alto: paso - 0.04, borde: 0.12 })
    }
    huellas.push([x, zc, 1.3, largo + 0.3])
  }
  // Exhibidor de carton de color (como los de las marcas), mirando a +z.
  function exhibidor (zona, x, z, ancho, alto, cant, color, texto) {
    const m = mat(color)
    caja3(ancho, alto, 0.04, m, x, alto / 2, z - 0.2)
    for (const xx of [x - ancho / 2, x + ancho / 2]) caja3(0.03, alto, 0.42, m, xx, alto / 2, z)
    const paso = (alto - 0.35) / cant
    for (let i = 0; i < cant; i++) {
      const y = 0.08 + i * paso
      caja3(ancho, 0.03, 0.4, m, x, y, z)
      caja3(ancho, 0.07, 0.02, m, x, y + 0.035, z + 0.2)
      sumar(zona, { desde: v(x - ancho / 2 + 0.03, y + 0.015, z + 0.05), dir: v(1, 0, 0), largo: ancho - 0.06, frente: v(0, 0, 1), alto: paso - 0.05, borde: 0.162, ty: 0.02 })
    }
    const c = cartel(texto, color, '#fff')
    c.scale.set(ancho / 1.6, ancho / 1.6, 1)
    c.position.set(x, alto - 0.12, z - 0.17)
    escena.add(c)
    huellas.push([x, z, ancho + 0.3, 0.75])
  }
  // Rack redondo de alambre con varios pisos (golosinas).
  const alambre = new THREE.MeshLambertMaterial({ color: '#333', wireframe: true })
  const aroRack = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 18, 1, true)
  const platoRack = new THREE.CylinderGeometry(0.42, 0.42, 0.012, 24)
  function rack (x, z, alto, pisos) {
    caja3(0.04, alto, 0.04, negro, x, alto / 2, z)
    for (let i = 0; i < pisos; i++) {
      const y = 0.35 + i * (alto - 0.4) / pisos
      const d = new THREE.Mesh(aroRack, alambre)
      d.position.set(x, y + 0.04, z)
      const plato = new THREE.Mesh(platoRack, negro)
      plato.position.set(x, y, z)
      escena.add(d, plato)
      // Un "estante" circular: se reparte por el borde, mirando hacia afuera.
      sumar('golosinas', { circulo: { x, z, r: 0.3 }, y: y + 0.01, alto: 0.2, borde: 0.125, ty: 0.03 })
    }
    huellas.push([x, z, 1.1, 1.1])
  }
  // Heladera vertical: cabezal iluminado con la marca, luz adentro, puerta de
  // vidrio con marco, manija y un reflejo.
  const interior = basico('#e9f6ff')
  const vidrio = basico('#cfe8ff', { transparent: true, opacity: 0.1, depthWrite: false })
  const reflejo = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: lienzo(64, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h)
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.42, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,.34)'); gr.addColorStop(0.58, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, w, h)
  }) })
  const aluminio = mat('#b9c1cc')
  const estanteFrio = mat('#c9d3dd')
  const tuboFrio = basico('#ffffff')
  function heladera (x, z, ancho) {
    const alto = 2.05
    caja3(0.04, alto, 0.7, negro, x - ancho / 2 + 0.02, alto / 2, z - 0.35)
    caja3(0.04, alto, 0.7, negro, x + ancho / 2 - 0.02, alto / 2, z - 0.35)
    caja3(ancho, 0.12, 0.7, negro, x, 0.06, z - 0.35)
    caja3(ancho, 0.24, 0.7, negro, x, alto - 0.12, z - 0.35)
    caja3(ancho, alto, 0.04, negro, x, alto / 2, z - 0.68)
    const fondo = new THREE.Mesh(new THREE.PlaneGeometry(ancho - 0.08, alto - 0.34), interior)
    fondo.position.set(x, alto / 2 - 0.05, z - 0.655)
    escena.add(fondo)
    // Tubo de luz arriba, adentro.
    caja3(ancho - 0.12, 0.025, 0.025, tuboFrio, x, alto - 0.27, z - 0.06)
    // Puerta: marco de aluminio, vidrio, reflejo y manija.
    for (const dx of [-ancho / 2 + 0.035, ancho / 2 - 0.035]) caja3(0.03, alto - 0.36, 0.03, aluminio, x + dx, alto / 2 - 0.06, z + 0.005)
    for (const yy of [0.13, alto - 0.25]) caja3(ancho - 0.04, 0.03, 0.03, aluminio, x, yy, z + 0.005)
    const puerta = new THREE.Mesh(new THREE.PlaneGeometry(ancho - 0.1, alto - 0.4), vidrio)
    puerta.position.set(x, alto / 2 - 0.06, z + 0.012)
    const brillo = new THREE.Mesh(new THREE.PlaneGeometry(ancho - 0.1, alto - 0.4), reflejo)
    brillo.position.set(x, alto / 2 - 0.06, z + 0.014)
    escena.add(puerta, brillo)
    caja3(0.025, 0.5, 0.04, aluminio, x + ancho / 2 - 0.09, 1.05, z + 0.04)
    // Cabezal con la franja de la marca.
    caja3(ancho - 0.02, 0.2, 0.03, franja, x, alto - 0.12, z + 0.012)
    caja3(ancho - 0.02, 0.022, 0.032, linea, x, alto - 0.225, z + 0.013)
    const cant = 5
    for (let i = 0; i < cant; i++) {
      const y = 0.14 + i * 0.35
      caja3(ancho - 0.08, 0.015, 0.6, estanteFrio, x, y, z - 0.32)
      sumar('heladeras', { desde: v(x - ancho / 2 + 0.06, y + 0.008, z - 0.12), dir: v(1, 0, 0), largo: ancho - 0.12, frente: v(0, 0, 1), alto: 0.33, borde: 0.1, ty: -0.008 })
    }
  }
  // Freezer horizontal (helados): cuerpo blanco, tapas de vidrio corredizas con
  // marco y el cartel al frente.
  function freezer (x, z, largo) {
    const blanco = mat('#f4f6f8')
    caja3(largo, 0.55, 0.7, blanco, x, 0.275, z)
    for (const dz of [-0.34, 0.34]) caja3(largo, 0.32, 0.03, blanco, x, 0.7, z + dz)
    for (const dx of [-largo / 2, largo / 2]) caja3(0.03, 0.32, 0.7, blanco, x + dx, 0.7, z)
    caja3(largo - 0.06, 0.02, 0.64, basico('#d0ebff', { transparent: true, opacity: 0.28, depthWrite: false }), x, 0.87, z)
    for (const dx of [-largo / 4, largo / 4]) { // dos tapas con su marco
      for (const dz of [-0.32, 0.32]) caja3(largo / 2 - 0.04, 0.025, 0.025, aluminio, x + dx, 0.875, z + dz)
      caja3(0.025, 0.025, 0.66, aluminio, x + dx - largo / 4 + 0.03, 0.875, z)
      caja3(0.025, 0.025, 0.66, aluminio, x + dx + largo / 4 - 0.03, 0.875, z)
    }
    caja3(largo, 0.16, 0.02, franja, x, 0.62, z + 0.36)
    caja3(largo, 0.02, 0.022, linea, x, 0.53, z + 0.361)
    const c = cartel('HELADOS', marca.azul, '#ffffff')
    c.scale.set(0.42, 0.34, 1)
    c.position.set(x, 0.62, z + 0.372)
    escena.add(c)
    for (let i = 0; i < 4; i++) sumar('freezer', { desde: v(x - largo / 2 + 0.06, 0.56, z - 0.24 + i * 0.16), dir: v(1, 0, 0), largo: largo - 0.12, frente: v(0, 0, 1), alto: 0.2, ty: 0.02 })
    huellas.push([x, z, largo + 0.3, 1.0])
  }

  // Disposicion del local (como la foto).
  estanteria('licores', -W / 2 + 0.36, -1.4, -9.6, 2.4, 7, 1)
  estanteria('almacen', -W / 2 + 0.36, -10.1, -13.3, 2.2, 6, 1)
  gondola(0.3, -3.2, -11.8, 1.55, 4)
  exhibidor('snacks', 0.3, -2.55, 0.72, 1.75, 4, '#f2c418', 'SNACKS')
  exhibidor('galletitas', 2.0, -3.9, 0.62, 1.6, 5, '#d6262e', 'GALLETITAS')
  rack(2.95, -2.6, 1.55, 4)
  rack(2.95, -4.7, 1.55, 4)
  // La caja: mostrador negro con tapa de madera, el monitor y la marca al frente.
  caja3(0.7, 1.0, 3.2, negro, 2.85, 0.5, -7.0)
  caja3(0.75, 0.04, 3.25, mat('#3b2a1e'), 2.85, 1.02, -7.0)
  caja3(0.012, 0.5, 3.0, franja, 2.494, 0.6, -7.0)
  caja3(0.014, 0.03, 3.0, linea, 2.493, 0.33, -7.0)
  caja3(0.35, 0.25, 0.04, mat('#111'), 2.75, 1.25, -6.2).rotation.y = -Math.PI / 2
  for (let z = -5.6; z > -8.6; z -= 1.4) caja3(0.04, 0.55, 1.1, negro, W / 2 - 0.08, 1.75, z)
  huellas.push([2.85, -7.0, 1.1, 3.5])
  for (let i = 0; i < 5; i++) heladera(-1.7 + i * 0.84, -15.2, 0.8)
  huellas.push([-0.02, -15.5, 4.5, 1.2])
  freezer(-2.6, -14.5, 1.3)

  // Luz y sombra "pintadas" en el piso (no cuestan nada al dibujar): un charco
  // de luz debajo de cada spot y la sombra suave al pie de cada mueble.
  const sombras = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: lienzo(256, 512, (g, w, h) => {
    const X = (x) => (x + W / 2) / W * w
    const Z = (z) => (z + L) / L * h
    g.fillStyle = 'rgba(20,10,4,.34)'
    g.fillRect(0, 0, w, h)
    g.globalCompositeOperation = 'destination-out'
    for (const [x, z] of spots) {
      const gr = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), 40)
      gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr
      g.fillRect(X(x) - 40, Z(z) - 40, 80, 80)
    }
    g.globalCompositeOperation = 'source-over'
    // La sombra difusa sale del "shadowBlur" (anda en todos los navegadores).
    g.shadowColor = 'rgba(12,6,2,.55)'
    g.shadowBlur = 10
    g.fillStyle = 'rgba(12,6,2,.3)'
    for (const [x, z, a, l] of huellas) g.fillRect(X(x - a / 2), Z(z - l / 2), a / W * w, l / L * h)
    g.shadowBlur = 0
  }) }))
  sombras.rotation.x = -Math.PI / 2
  sombras.position.set(0, 0.004, -L / 2)
  sombras.renderOrder = 1
  escena.add(sombras)

  // Carteles colgantes de cada zona: fondo oscuro, letras claras y la linea de la marca.
  const colgar = (texto, x, y, z, rot) => {
    const c = cartel(texto, '#17191f', '#ffffff', marca.acento)
    c.material.side = THREE.DoubleSide
    c.position.set(x, y, z)
    c.rotation.y = rot || 0
    escena.add(c)
    for (const dx of [-0.7, 0.7]) caja3(0.01, H - y - 0.2, 0.01, negro, x + Math.cos(rot || 0) * dx, (H + y + 0.2) / 2, z - Math.sin(rot || 0) * dx)
  }
  colgar('HELADOS', -2.5, 2.3, -14.3)
  colgar('LICORES Y VINOS', -2.6, 2.6, -5.5, Math.PI / 2)
  colgar('GOLOSINAS', 2.6, 2.55, -3.6, -Math.PI / 2)
  colgar('CAJA', 2.4, 2.55, -7.0, -Math.PI / 2)
  colgar('ALMACÉN', -2.6, 2.55, -11.7, Math.PI / 2)
  colgar('BEBIDAS FRÍAS', 0.3, 2.45, -14.6)
  // El nombre de la tienda en la pared del fondo, arriba de las heladeras.
  const nombre = cartel(String(op.nombre || 'Bienvenidos').toUpperCase(), marca.azul, '#fff')
  nombre.scale.set(1.5, 1.5, 1)
  nombre.position.set(0.3, 2.82, -15.93)
  escena.add(nombre)
  let vivo = true
  if (op.logo) {
    new THREE.TextureLoader().load(op.logo, (t) => {
      if (!vivo) { t.dispose(); return }
      t.colorSpace = THREE.SRGBColorSpace
      texturas.push(t)
      const logo = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ map: t }))
      logo.position.set(-2.35, 2.82, -15.92)
      escena.add(logo)
      pedir()
    }, undefined, () => { /* sin logo: queda el nombre */ })
  }

  // ---------- Los productos ----------
  const porZona = {}
  for (const p of op.productos) (porZona[zonaDe(p)] = porZona[zonaDe(p)] || []).push(p)
  // Donde va cada zona (si no entra, sigue en el siguiente mueble).
  const destinos = {
    heladeras: ['heladeras', 'gondolaOeste'],
    licores: ['licores', 'almacen'],
    freezer: ['freezer'],
    snacks: ['snacks', 'gondolaEste'],
    galletitas: ['galletitas', 'gondolaEste'],
    golosinas: ['golosinas', 'gondolaEste', 'gondolaOeste'],
    almacen: ['gondolaOeste', 'almacen', 'gondolaEste']
  }
  const puestos = [] // {p, forma, pos, frente}
  const usado = {}
  const cursor = {} // mueble -> { nivel, t, puestos }
  function acomodar (mueble, lista, repetir) {
    const nivs = niveles[mueble] || []
    const cu = cursor[mueble] = cursor[mueble] || { nivel: 0, t: 0, lista: [] }
    let i = 0
    const total = lista.length
    if (!total) return []
    const sobran = []
    for (; cu.nivel < nivs.length; cu.nivel++, cu.t = 0) {
      const n = nivs[cu.nivel]
      if (n.circulo) {
        const forma = formaDe(lista[i % total], zonaDe(lista[i % total]))
        const cant = Math.floor((2 * Math.PI * n.circulo.r) / (FORMAS[forma][0] + 0.02))
        for (let k = 0; k < cant; k++) {
          if (i >= total && !repetir) break
          const p = lista[i % total]
          const a = (k / cant) * Math.PI * 2
          puestos.push({ p, niv: n, forma: formaDe(p, zonaDe(p)), pos: v(n.circulo.x + Math.cos(a) * n.circulo.r, n.y, n.circulo.z + Math.sin(a) * n.circulo.r), frente: v(Math.cos(a), 0, Math.sin(a)) })
          cu.lista.push(p)
          i++
        }
        if (i >= total && !repetir) { cu.nivel++; break }
        continue
      }
      let t = cu.t
      let saltos = 0
      while (t < n.largo && saltos <= total) {
        if (i >= total && !repetir) break
        const p = lista[i % total]
        const forma = formaDe(p, zonaDe(p))
        const [w, h] = FORMAS[forma]
        if (h > n.alto && forma !== 'botella') { i++; saltos++; continue }
        saltos = 0
        if (t + w > n.largo) break
        // Frentes: los mas vendidos ocupan 2 lugares (como en el local).
        const frentes = i < total && p.rank && p.rank <= 15 ? 2 : 1
        for (let f = 0; f < frentes && t + w <= n.largo; f++) {
          puestos.push({ p, niv: n, forma, pos: n.desde.clone().addScaledVector(n.dir, t + w / 2), frente: n.frente })
          t += w + 0.012
        }
        cu.lista.push(p)
        i++
      }
      cu.t = t
      if (i >= total && !repetir) break
    }
    for (let k = i; k < total; k++) sobran.push(lista[k])
    return sobran
  }
  for (const [zona, lista] of Object.entries(porZona)) {
    let resto = lista
    for (const m of destinos[zona]) {
      if (!resto.length) break
      if (usado[m]) continue
      const ultimo = m === destinos[zona][destinos[zona].length - 1]
      const queda = acomodar(m, resto, false)
      if (queda.length < resto.length) usado[m] = true
      resto = queda
      if (ultimo) break
    }
  }
  // Lo que sobra de cada mueble se completa con los mismos productos (mas frentes,
  // como en el local); los vacios, con lo que mas se vende.
  const top = op.productos.filter((p) => p.rank).sort((a, b) => a.rank - b.rank)
  for (const m of Object.keys(niveles)) {
    const ya = cursor[m] && cursor[m].lista.length ? [...new Set(cursor[m].lista)] : top.filter((p) => destinos[zonaDe(p)].includes(m)).concat(top).slice(0, 40)
    if (ya.length) acomodar(m, ya, true)
  }

  // Atlas con el frente de cada producto distinto, y otro con su precio.
  const celdaDe = new Map()
  const dondeDe = new Map() // producto -> donde esta su primer frente (para pedir primero las fotos de cerca)
  const atlas = document.createElement('canvas')
  atlas.width = atlas.height = N * CELDA
  const g = atlas.getContext('2d')
  g.imageSmoothingQuality = 'high'
  const texAtlas = new THREE.CanvasTexture(atlas)
  texAtlas.colorSpace = THREE.SRGBColorSpace
  texAtlas.anisotropy = Math.min(4, render.capabilities.getMaxAnisotropy())
  texAtlas.generateMipmaps = true
  texturas.push(texAtlas)
  let atlasSucio = false
  const colorDe = (p) => {
    const c = new THREE.Color(op.color(p.categoria))
    const hsl = {}
    c.getHSL(hsl)
    c.setHSL((hsl.h + (azar(p.id) - 0.5) * 0.12 + 1) % 1, Math.min(1, hsl.s * (0.75 + azar(p.id + 's') * 0.4)), Math.min(0.62, Math.max(0.28, hsl.l + (azar(p.id + 'l') - 0.5) * 0.25)))
    return c
  }
  function dibujarFrente (p, celda) {
    const k = CELDA / 64
    const x = (celda % N) * CELDA
    const y = Math.floor(celda / N) * CELDA
    const c = colorDe(p)
    g.fillStyle = '#' + c.getHexString()
    g.fillRect(x, y, CELDA, CELDA)
    g.fillStyle = 'rgba(255,255,255,.92)'
    g.fillRect(x + 4 * k, y + 18 * k, CELDA - 8 * k, 30 * k)
    const palabras = String(p.nombre).toUpperCase().split(/\s+/)
    g.fillStyle = '#111'
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.font = '900 ' + 11 * k + 'px system-ui, sans-serif'
    g.fillText((palabras[1] || palabras[0]).slice(0, 10), x + CELDA / 2, y + 30 * k, CELDA - 10 * k)
    g.font = '700 ' + 8 * k + 'px system-ui, sans-serif'
    g.fillText(palabras.slice(2, 5).join(' ').slice(0, 14), x + CELDA / 2, y + 42 * k, CELDA - 10 * k)
    g.fillStyle = 'rgba(255,255,255,.85)'
    g.font = '800 ' + 8 * k + 'px system-ui, sans-serif'
    g.fillText((palabras[0] || '').slice(0, 12), x + CELDA / 2, y + 12 * k, CELDA - 6 * k)
  }
  // Precios: una tirita por producto (amarilla; roja si esta en promo), como la del estante.
  const PW = 64; const PH = 32
  const atlasPrecios = document.createElement('canvas')
  atlasPrecios.width = N * PW; atlasPrecios.height = N * PH
  const gp = atlasPrecios.getContext('2d')
  function dibujarPrecio (p, celda) {
    const x = (celda % N) * PW
    const y = Math.floor(celda / N) * PH
    gp.fillStyle = p.promo ? '#d41f2a' : '#ffd43b'
    gp.fillRect(x, y, PW, PH)
    gp.fillStyle = p.promo ? '#ffffff' : '#111111'
    gp.textAlign = 'center'
    gp.textBaseline = 'middle'
    gp.font = '900 17px system-ui, sans-serif'
    gp.fillText(String(p.precio || ''), x + PW / 2, y + PH / 2 + 1, PW - 6)
  }
  for (const pu of puestos) {
    if (celdaDe.has(pu.p.id)) continue
    const celda = celdaDe.size % (N * N)
    celdaDe.set(pu.p.id, celda)
    dondeDe.set(pu.p, pu.pos)
    dibujarFrente(pu.p, celda)
    dibujarPrecio(pu.p, celda)
  }
  texAtlas.needsUpdate = true
  const texPrecios = new THREE.CanvasTexture(atlasPrecios)
  texPrecios.colorSpace = THREE.SRGBColorSpace
  texPrecios.anisotropy = texAtlas.anisotropy
  texturas.push(texPrecios)

  // Las fotos: de a pocas, primero las de los productos que estan cerca de donde
  // esta parado el cliente. Asi entrar al local no baja cientos de fotos de golpe.
  const sinFoto = [...dondeDe.keys()].filter((p) => p.foto)
  let bajando = 0
  function pedirFotos () {
    if (!vivo || !sinFoto.length || bajando >= calidad.fotos) return
    const d2 = (p) => { const q = dondeDe.get(p); return (q.x - yo.x) ** 2 + (q.z - yo.z) ** 2 }
    sinFoto.sort((a, b) => d2(a) - d2(b))
    while (bajando < calidad.fotos && sinFoto.length && d2(sinFoto[0]) < 64) {
      const p = sinFoto.shift()
      const celda = celdaDe.get(p.id)
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.decoding = 'async'
      bajando++
      const fin = () => { bajando--; if (vivo) pedirFotos() }
      img.onload = () => {
        if (vivo && img.width) {
          const x = (celda % N) * CELDA
          const y = Math.floor(celda / N) * CELDA
          g.fillStyle = '#fff'
          g.fillRect(x, y, CELDA, CELDA)
          const k = Math.min(CELDA / img.width, CELDA / img.height)
          g.drawImage(img, x + (CELDA - img.width * k) / 2, y + (CELDA - img.height * k) / 2, img.width * k, img.height * k)
          atlasSucio = true
          pedir()
        }
        fin()
      }
      img.onerror = fin
      img.src = p.foto
    }
  }

  // Geometrias base (con la base en el piso del estante).
  const geos = {}
  const torno = (puntos, lados) => new THREE.LatheGeometry(puntos.map(([r, y]) => new THREE.Vector2(r, y)), lados)
  // Botella: cuerpo, hombro, cuello y tapa.
  geos.botella = torno([[0, 0], [0.46, 0], [0.5, 0.03], [0.5, 0.58], [0.45, 0.67], [0.22, 0.79], [0.17, 0.83], [0.17, 0.92], [0.21, 0.925], [0.21, 0.985], [0.17, 1], [0, 1]], 16)
  // Lata: con el borde de arriba y de abajo.
  geos.lata = torno([[0, 0], [0.4, 0], [0.5, 0.05], [0.5, 0.9], [0.43, 0.97], [0.43, 1], [0, 0.985]], 16)
  // Pote de helado: mas ancho arriba, con tapa.
  geos.pote = torno([[0, 0], [0.42, 0], [0.5, 0.82], [0.53, 0.83], [0.53, 1], [0, 1]], 16)
  // Bolsa (snacks): inflada al medio y cerrada arriba y abajo.
  geos.bolsa = (() => {
    const gb = new THREE.BoxGeometry(1, 1, 1, 4, 6, 1).translate(0, 0.5, 0)
    const pos = gb.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      const panza = 0.16 + 0.84 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, y))), 0.6)
      const x = pos.getX(i)
      pos.setZ(i, pos.getZ(i) * panza * (1 - 0.55 * x * x * 4 * 0.5))
    }
    gb.computeVertexNormals()
    return gb
  })()
  for (const k of ['caja', 'chico']) geos[k] = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  // Donde va la etiqueta en cada forma: [ancho, alto, altura del centro, adelante] (en proporcion).
  const ETIQUETA = { botella: [0.85, 0.34, 0.33, 0.51], lata: [0.9, 0.74, 0.49, 0.51], pote: [0.8, 0.62, 0.42, 0.5], bolsa: [0.9, 0.78, 0.5, 0.52], caja: [0.96, 0.96, 0.5, 0.51], chico: [0.96, 0.96, 0.5, 0.51] }

  const cuerpos = {} // forma -> InstancedMesh
  const deInstancia = {} // forma -> [puesto]
  const total = Math.max(1, puestos.length)
  const celdas = new Float32Array(total)
  // El frente y el precio se leen de su atlas: a cada pieza le toca su cuadrito.
  const conAtlas = (material, filas) => {
    material.onBeforeCompile = (s) => {
      s.vertexShader = 'attribute float celda;\n' + s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vMapUv = vec2((uv.x + mod(celda, ${N}.0)) / ${N}.0, (uv.y + (${filas}.0 - 1.0 - floor(celda / ${N}.0))) / ${filas}.0);`)
    }
    return material
  }
  const plano = new THREE.PlaneGeometry(1, 1)
  const etiquetas = new THREE.InstancedMesh(plano, conAtlas(new THREE.MeshBasicMaterial({ map: texAtlas }), N), total)
  const precios = new THREE.InstancedMesh(plano.clone(), conAtlas(new THREE.MeshBasicMaterial({ map: texPrecios }), N), total)
  const q = new THREE.Quaternion()
  const arriba = v(0, 1, 0)
  const uno = v(1, 1, 1)
  // Pone (o mueve) un producto con su etiqueta: "sube" y "crece" son para el elegido.
  function ubicar (pu, sube, crece) {
    const [w, h, d] = FORMAS[pu.forma]
    const [ew, eh, ey, ez] = ETIQUETA[pu.forma]
    const esc = pu.esc * crece
    q.setFromAxisAngle(arriba, pu.giro)
    const base = pu.pos.clone()
    base.y += sube
    m4.compose(base, q, v(w * esc, h * esc, d * esc))
    cuerpos[pu.forma].setMatrixAt(pu.k, m4)
    const adelante = v(Math.sin(pu.giro), 0, Math.cos(pu.giro))
    const pos = base.clone().addScaledVector(adelante, d * esc * ez + 0.0015)
    pos.y += h * esc * ey
    m4.compose(pos, q, v(w * esc * ew, h * esc * eh, 1))
    etiquetas.setMatrixAt(pu.ie, m4)
  }
  let ie = 0
  for (const forma of Object.keys(FORMAS)) {
    const lista = puestos.filter((x) => x.forma === forma)
    if (!lista.length) continue
    const malla = new THREE.InstancedMesh(geos[forma], new THREE.MeshLambertMaterial({ color: '#ffffff' }), lista.length)
    cuerpos[forma] = malla
    deInstancia[forma] = lista
    const d = FORMAS[forma][2]
    lista.forEach((pu, k) => {
      pu.k = k
      pu.ie = ie
      pu.giro = Math.atan2(pu.frente.x, pu.frente.z) + (azar(pu.p.id + k) - 0.5) * 0.08
      pu.esc = 0.96 + azar(pu.p.id) * 0.08
      pu.alto = FORMAS[forma][1] * pu.esc
      ubicar(pu, 0, 1)
      malla.setColorAt(k, forma === 'botella' && zonaDe(pu.p) === 'licores' ? colorDe(pu.p).multiplyScalar(0.55) : colorDe(pu.p))
      celdas[ie] = celdaDe.get(pu.p.id)
      // El precio en el borde del estante, apenas inclinado hacia quien mira.
      const pp = pu.pos.clone().addScaledVector(pu.frente, (pu.niv.borde != null ? pu.niv.borde : d / 2 + 0.02) + 0.004)
      pp.y += pu.niv.ty != null ? pu.niv.ty : -0.013
      q.setFromAxisAngle(arriba, Math.atan2(pu.frente.x, pu.frente.z))
      m4.compose(pp, q, v(0.07, 0.035, 1))
      precios.setMatrixAt(ie, m4)
      ie++
    })
    malla.instanceMatrix.needsUpdate = true
    if (malla.instanceColor) malla.instanceColor.needsUpdate = true
    escena.add(malla)
  }
  const atributoCelda = new THREE.InstancedBufferAttribute(celdas, 1)
  etiquetas.geometry.setAttribute('celda', atributoCelda)
  precios.geometry.setAttribute('celda', atributoCelda)
  etiquetas.count = ie
  precios.count = ie
  escena.add(etiquetas, precios)

  // Flecha de acento arriba del elegido.
  const flecha = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 12), basico(marca.acento))
  flecha.rotation.x = Math.PI
  flecha.visible = false
  escena.add(flecha)

  // ---------- Camara: mirar, caminar, acercarse ----------
  const yo = { x: -1.0, z: -0.8, yaw: 0.06, pitch: 0.02 }
  const libre = (x, z) => {
    x = Math.max(-2.55, Math.min(2.3, x))
    z = Math.max(-14.4, Math.min(-0.6, z))
    const bloques = [[-0.5, 1.1, -12.2, -2.1], [2.2, 3.5, -8.9, -5.1], [2.35, 3.5, -5.3, -2.0], [1.55, 2.45, -4.35, -3.4], [-3.5, -1.75, -15, -13.95]]
    for (const [x0, x1, z0, z1] of bloques) {
      if (x > x0 && x < x1 && z > z0 && z < z1) {
        const op2 = [[x0 - 0.01, z, x - x0], [x1 + 0.01, z, x1 - x], [x, z0 - 0.01, z - z0], [x, z1 + 0.01, z1 - z]].sort((a, b) => a[2] - b[2])[0]
        x = op2[0]; z = op2[1]
      }
    }
    return [x, z]
  }
  const pocoMov = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  let anim = null
  const ir = (dest, dur) => {
    const desde = { ...yo }
    let dy = dest.yaw - desde.yaw
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    anim = { desde, hasta: { ...dest, yaw: desde.yaw + dy }, t0: performance.now(), dur: pocoMov ? 1 : (dur || 900) }
    inercia.yaw = inercia.pitch = 0
    pedir()
  }
  const mirarA = (x, z, px2, py, pz) => ({ yaw: Math.atan2(-(px2 - x), -(pz - z)), pitch: Math.max(-0.7, Math.min(0.5, Math.atan2(py - OJO, Math.hypot(px2 - x, pz - z)))) })

  const ESTACIONES = [
    { id: 'entrada', nombre: '🚪 Entrada', x: -1.0, z: -0.8, yaw: 0.06, pitch: 0.02 },
    { id: 'licores', nombre: '🍷 Licores', x: -1.4, z: -5.2, yaw: Math.PI / 2, pitch: -0.05 },
    { id: 'snacks', nombre: '🍟 Snacks', x: 1.65, z: -6.5, yaw: Math.PI / 2, pitch: -0.25 },
    { id: 'golosinas', nombre: '🍬 Golosinas', x: 1.8, z: -1.4, yaw: -0.36, pitch: -0.25 },
    { id: 'almacen', nombre: '🥫 Almacén', x: -1.2, z: -8.5, yaw: -Math.PI / 2, pitch: -0.25 },
    { id: 'heladeras', nombre: '🥤 Heladeras', x: 0.3, z: -12.9, yaw: 0, pitch: -0.12 },
    { id: 'helados', nombre: '🍦 Helados', x: -1.5, z: -12.9, yaw: 0.6, pitch: -0.55 },
    { id: 'caja', nombre: '🧾 Caja', x: 1.4, z: -7, yaw: -Math.PI / 2, pitch: -0.1 }
  ]
  // En que sector esta parado (para marcarlo en la tienda).
  let sector = ''
  function avisarSector () {
    let mejor = null
    for (const e of ESTACIONES) { const d = (e.x - yo.x) ** 2 + (e.z - yo.z) ** 2; if (!mejor || d < mejor.d) mejor = { id: e.id, d } }
    if (mejor && mejor.id !== sector) { sector = mejor.id; op.alMoverse && op.alMoverse(sector) }
  }

  // ---------- Tocar, arrastrar, pellizcar ----------
  lienzoGL.style.touchAction = 'none'
  const ray = new THREE.Raycaster()
  const punto = new THREE.Vector2()
  const dedos = new Map() // los dedos (o el mouse) que estan apoyados
  let toque = null
  let pellizco = 0
  let elegido = null
  let sel = null // la animacion del elegido: { pu, t0, sube }
  const inercia = { yaw: 0, pitch: 0 }
  const mando = { av: 0, giro: 0 } // botones / teclas mantenidas
  const lugar = (ev) => { const r = lienzoGL.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top, r] }
  const apuntado = (x, y, r) => {
    punto.set((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1)
    ray.setFromCamera(punto, camara)
    const golpes = ray.intersectObjects(Object.values(cuerpos), false)
    if (golpes.length && golpes[0].distance < 7) {
      const gol = golpes[0]
      const forma = Object.keys(cuerpos).find((f) => cuerpos[f] === gol.object)
      return deInstancia[forma][gol.instanceId]
    }
    return null
  }
  const alBajar = (ev) => {
    const [x, y] = lugar(ev)
    dedos.set(ev.pointerId, [x, y])
    try { lienzoGL.setPointerCapture(ev.pointerId) } catch (e) { /* ya no esta */ }
    if (dedos.size === 1) { toque = { x, y, x0: x, y0: y, movio: false, id: ev.pointerId, t: performance.now() }; inercia.yaw = inercia.pitch = 0 } else { toque = null; pellizco = 0 }
    op.alTocar && op.alTocar()
  }
  const alMover = (ev) => {
    const [x, y, r] = lugar(ev)
    if (dedos.has(ev.pointerId)) dedos.set(ev.pointerId, [x, y])
    // Dos dedos: separar = avanzar, juntar = retroceder.
    if (dedos.size === 2) {
      const [a, b] = [...dedos.values()]
      const d = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (pellizco) {
        const paso = (d - pellizco) * 0.012
        if (Math.abs(paso) > 0.004) {
          anim = null
          const [nx, nz] = libre(yo.x - Math.sin(yo.yaw) * paso, yo.z - Math.cos(yo.yaw) * paso)
          yo.x = nx; yo.z = nz
          pedir()
        }
      }
      pellizco = d
      return
    }
    if (!toque || ev.pointerId !== toque.id) {
      // Con mouse, sin apretar: la manito sobre lo que se puede elegir.
      if (ev.pointerType === 'mouse' && !dedos.size && op.alApuntar) {
        const ahora = performance.now()
        if (ahora - ultimoApunte > 60) { ultimoApunte = ahora; op.alApuntar(!!apuntado(x, y, r)) }
      }
      return
    }
    if (Math.hypot(x - toque.x0, y - toque.y0) > 7) toque.movio = true
    if (toque.movio) {
      anim = null
      const ahora = performance.now()
      const dt = Math.max(1, ahora - toque.t)
      const dyaw = (x - toque.x) * 0.0055
      const dpitch = (y - toque.y) * 0.004
      yo.yaw += dyaw
      yo.pitch = Math.max(-0.8, Math.min(0.55, yo.pitch + dpitch))
      inercia.yaw = dyaw / dt * 16
      inercia.pitch = dpitch / dt * 16
      toque.t = ahora
      pedir()
    }
    toque.x = x; toque.y = y
  }
  let ultimoApunte = 0
  const alSoltar = (ev) => {
    dedos.delete(ev.pointerId)
    pellizco = 0
    if (!toque || ev.pointerId !== toque.id) return
    const t = toque
    toque = null
    if (t.movio) { if (performance.now() - t.t > 80 || pocoMov) inercia.yaw = inercia.pitch = 0; pedir(); return }
    const [x, y, r] = lugar(ev)
    const pu = apuntado(x, y, r)
    if (pu) return elegir(pu)
    const enPiso = ray.intersectObject(piso)[0]
    if (enPiso) {
      const [nx, nz] = libre(enPiso.point.x, enPiso.point.z)
      ir({ x: nx, z: nz, yaw: yo.yaw, pitch: Math.max(yo.pitch, -0.15) }, Math.min(1600, 350 + Math.hypot(nx - yo.x, nz - yo.z) * 220))
    }
  }
  function soltarElegido () {
    if (sel) { ubicar(sel.pu, 0, 1); marcarMatrices(sel.pu) }
    sel = null
    elegido = null
    flecha.visible = false
  }
  function marcarMatrices (pu) {
    cuerpos[pu.forma].instanceMatrix.needsUpdate = true
    etiquetas.instanceMatrix.needsUpdate = true
  }
  function elegir (pu) {
    soltarElegido()
    elegido = pu
    sel = { pu, t0: performance.now() }
    flecha.visible = true
    flecha.position.copy(pu.pos)
    flecha.position.y += pu.alto + 0.13
    // Acercarse: pararse adelante del producto, mirandolo.
    const parado = pu.pos.clone().addScaledVector(pu.frente, 0.95)
    if (zonaDe(pu.p) === 'freezer') parado.set(pu.pos.x + 0.2, 0, pu.pos.z + 1.0)
    const [x, z] = libre(parado.x, parado.z)
    ir({ x, z, ...mirarA(x, z, pu.pos.x, pu.pos.y + pu.alto / 2, pu.pos.z) }, 800)
    op.alElegir && op.alElegir(pu.p)
  }
  const caminar = (paso, dur) => {
    const [x, z] = libre(yo.x - Math.sin(yo.yaw) * paso, yo.z - Math.cos(yo.yaw) * paso)
    ir({ x, z, yaw: yo.yaw, pitch: yo.pitch }, dur || 250)
  }
  const alRueda = (ev) => { ev.preventDefault(); caminar(-Math.sign(ev.deltaY) * 0.5) }
  const TECLAS = { ArrowUp: ['av', 1], w: ['av', 1], W: ['av', 1], ArrowDown: ['av', -1], s: ['av', -1], S: ['av', -1], ArrowLeft: ['giro', 1], a: ['giro', 1], A: ['giro', 1], ArrowRight: ['giro', -1], d: ['giro', -1], D: ['giro', -1] }
  const sinTeclado = (ev) => (ev.target && /input|textarea|select/i.test(ev.target.tagName)) || document.body.classList.contains('con-hoja') || ev.ctrlKey || ev.metaKey || ev.altKey
  const alTecla = (ev) => {
    const t = TECLAS[ev.key]
    if (!t || sinTeclado(ev)) return
    ev.preventDefault()
    anim = null
    mando[t[0]] = t[1]
    op.alTocar && op.alTocar()
    pedir()
  }
  const alSoltarTecla = (ev) => { const t = TECLAS[ev.key]; if (t && mando[t[0]] === t[1]) mando[t[0]] = 0 }
  const alPerderFoco = () => { mando.av = mando.giro = 0; dedos.clear(); toque = null }
  lienzoGL.addEventListener('pointerdown', alBajar)
  lienzoGL.addEventListener('pointermove', alMover)
  lienzoGL.addEventListener('pointerup', alSoltar)
  lienzoGL.addEventListener('pointercancel', (ev) => { dedos.delete(ev.pointerId); toque = null; pellizco = 0 })
  lienzoGL.addEventListener('pointerleave', () => { if (op.alApuntar) op.alApuntar(false) })
  lienzoGL.addEventListener('wheel', alRueda, { passive: false })
  lienzoGL.addEventListener('contextmenu', (ev) => ev.preventDefault())
  window.addEventListener('keydown', alTecla)
  window.addEventListener('keyup', alSoltarTecla)
  window.addEventListener('blur', alPerderFoco)

  // El celular puede quitarle el 3D a la pagina (poca memoria, otra app): se
  // avisa a la tienda para que siga en 2D, sin romper nada.
  const alPerder3D = (ev) => { ev.preventDefault(); if (vivo && op.alFallar) op.alFallar('contexto') }
  lienzoGL.addEventListener('webglcontextlost', alPerder3D)

  // ---------- Dibujar (solo cuando algo cambia y se ve) ----------
  let pendiente = false
  let aLaVista = true
  let atlasT = 0
  let antes = 0
  let lentos = 0
  let fotosT = 0
  function pedir () { if (!pendiente && vivo && aLaVista && !document.hidden) { pendiente = true; requestAnimationFrame(cuadro) } }
  function cuadro (ahora) {
    pendiente = false
    if (!vivo) return
    const dt = antes ? Math.min(50, ahora - antes) : 16
    let seguir = false
    if (anim) {
      const t = Math.min(1, (ahora - anim.t0) / anim.dur)
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      for (const k of ['x', 'z', 'yaw', 'pitch']) yo[k] = anim.desde[k] + (anim.hasta[k] - anim.desde[k]) * e
      if (t >= 1) anim = null
      else seguir = true
    }
    // Botones y teclas mantenidas: caminar y girar parejo.
    if (mando.av || mando.giro) {
      yo.yaw += mando.giro * 0.0019 * dt
      if (mando.av) { const paso = mando.av * 0.0026 * dt; const [x, z] = libre(yo.x - Math.sin(yo.yaw) * paso, yo.z - Math.cos(yo.yaw) * paso); yo.x = x; yo.z = z }
      seguir = true
    }
    // Despues de arrastrar, la vista sigue un poquito y frena sola.
    if (!toque && (Math.abs(inercia.yaw) > 0.0004 || Math.abs(inercia.pitch) > 0.0004)) {
      yo.yaw += inercia.yaw * dt / 16
      yo.pitch = Math.max(-0.8, Math.min(0.55, yo.pitch + inercia.pitch * dt / 16))
      const freno = Math.pow(0.9, dt / 16)
      inercia.yaw *= freno; inercia.pitch *= freno
      seguir = true
    }
    // El elegido sube un poco y crece (y queda asi mientras este elegido).
    if (sel && !sel.listo) {
      const t = pocoMov ? 1 : Math.min(1, (ahora - sel.t0) / 260)
      const e = 1 - Math.pow(1 - t, 3)
      ubicar(sel.pu, 0.035 * e, 1 + 0.14 * e)
      marcarMatrices(sel.pu)
      flecha.position.y = sel.pu.pos.y + sel.pu.alto * (1 + 0.14 * e) + 0.035 * e + 0.1
      if (t >= 1) sel.listo = true
      else seguir = true
    }
    if (atlasSucio && ahora - atlasT > 400) { texAtlas.needsUpdate = true; atlasSucio = false; atlasT = ahora }
    if (atlasSucio) seguir = true
    camara.position.set(yo.x, OJO, yo.z)
    camara.rotation.set(yo.pitch, yo.yaw, 0)
    render.render(escena, camara)
    // Si el equipo va lento mientras se mueve, baja la definicion (hasta 1) y queda fluido.
    if (antes && seguir) {
      if (ahora - antes > 42) lentos++
      else if (lentos > 0) lentos--
      if (lentos > 14 && px > 1) { px = Math.max(1, px - 0.25); render.setPixelRatio(px); render.setSize(caja.clientWidth || ancho0, caja.clientHeight || alto0); lentos = 0 }
    }
    antes = seguir ? ahora : 0
    if (!seguir || ahora - fotosT > 700) { fotosT = ahora; pedirFotos(); avisarSector() }
    if (seguir) pedir()
  }
  const ro = new ResizeObserver(() => {
    const w = caja.clientWidth; const h = caja.clientHeight
    if (!w || !h) return
    render.setSize(w, h)
    camara.aspect = w / h
    // En vertical (celular) se abre un poco mas el angulo: entra mas local en la pantalla.
    camara.fov = w < h ? 76 : 66
    camara.updateProjectionMatrix()
    pedir()
  })
  ro.observe(caja)
  // Fuera de la pantalla (o con la pestaña oculta) no se dibuja nada.
  const io = new IntersectionObserver((e) => { aLaVista = e[e.length - 1].isIntersecting; if (aLaVista) pedir() })
  io.observe(caja)
  const alVolverAVer = () => { if (!document.hidden) { antes = 0; pedir() } else alPerderFoco() }
  document.addEventListener('visibilitychange', alVolverAVer)
  pedir()

  return {
    calidad: calidad.nombre,
    estaciones: ESTACIONES.map(({ id, nombre }) => ({ id, nombre })),
    irA (id) { const e = ESTACIONES.find((x) => x.id === id); if (e) ir(e, 1100) },
    // Botones de la pantalla: mantener apretado camina (av: 1 / -1) o gira (giro: 1 / -1); 0 frena.
    mando (m) { if (m.av != null) mando.av = m.av; if (m.giro != null) mando.giro = m.giro; if (mando.av || mando.giro) { anim = null; op.alTocar && op.alTocar() } pedir() },
    soltar () { soltarElegido(); pedir() },
    cerrar () {
      vivo = false
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('keydown', alTecla)
      window.removeEventListener('keyup', alSoltarTecla)
      window.removeEventListener('blur', alPerderFoco)
      document.removeEventListener('visibilitychange', alVolverAVer)
      lienzoGL.removeEventListener('webglcontextlost', alPerder3D)
      escena.traverse((o) => {
        if (o.geometry) o.geometry.dispose()
        const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
        for (const m of ms) { if (m.map) m.map.dispose(); m.dispose() }
      })
      for (const t of texturas) t.dispose()
      atlas.width = atlas.height = atlasPrecios.width = atlasPrecios.height = 1
      render.dispose()
      render.forceContextLoss()
    }
  }
}
