import { ref, onMounted, onUnmounted, type Ref } from 'vue'
import type { PipelineNode, PipelineSegment } from '@/types'

interface WebGLState {
  gl: WebGLRenderingContext | null
  program: WebGLProgram | null
  animationId: number | null
  nodes: PipelineNode[]
  segments: PipelineSegment[]
  cameraRotation: { x: number; y: number }
  isDragging: boolean
  lastMouse: { x: number; y: number }
}

const vertexShaderSource = `
  attribute vec3 aPosition;
  attribute vec3 aColor;
  uniform mat4 uModelViewMatrix;
  uniform mat4 uProjectionMatrix;
  varying vec3 vColor;
  
  void main() {
    gl_Position = uProjectionMatrix * uModelViewMatrix * vec4(aPosition, 1.0);
    vColor = aColor;
  }
`

const fragmentShaderSource = `
  precision mediump float;
  varying vec3 vColor;
  
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
  }
`

function createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Shader compile error:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  
  return shader
}

function createProgram(gl: WebGLRenderingContext, vertexShader: WebGLShader, fragmentShader: WebGLShader): WebGLProgram | null {
  const program = gl.createProgram()
  if (!program) return null
  
  gl.attachShader(program, vertexShader)
  gl.attachShader(program, fragmentShader)
  gl.linkProgram(program)
  
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  
  return program
}

function createProjectionMatrix(aspect: number): Float32Array {
  const fieldOfView = 45 * Math.PI / 180
  const height = 1.0
  const width = aspect * height
  const near = 0.1
  const far = 1000.0
  
  return new Float32Array([
    height / (Math.tan(fieldOfView / 2) * width), 0, 0, 0,
    0, 1 / Math.tan(fieldOfView / 2), 0, 0,
    0, 0, -(far + near) / (far - near), -1,
    0, 0, -(2 * far * near) / (far - near), 0
  ])
}

function createModelViewMatrix(rotX: number, rotY: number): Float32Array {
  const cosX = Math.cos(rotX)
  const sinX = Math.sin(rotX)
  const cosY = Math.cos(rotY)
  const sinY = Math.sin(rotY)
  
  return new Float32Array([
    cosY, sinX * sinY, -cosX * sinY, 0,
    0, cosX, sinX, 0,
    sinY, -sinX * cosY, cosX * cosY, 0,
    0, 0, -5, 1
  ])
}

export function usePipelineWebGL(
  canvasRef: Ref<HTMLCanvasElement | null>,
  nodes: () => PipelineNode[],
  segments: () => PipelineSegment[]
) {
  const state = ref<WebGLState>({
    gl: null,
    program: null,
    animationId: null,
    nodes: [],
    segments: [],
    cameraRotation: { x: 0.3, y: 0.5 },
    isDragging: false,
    lastMouse: { x: 0, y: 0 }
  })

  function initWebGL() {
    const canvas = canvasRef.value
    if (!canvas) return
    
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false })
    if (!gl) {
      console.error('WebGL not supported')
      return
    }
    
    const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource)
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource)
    
    if (!vertexShader || !fragmentShader) return
    
    const program = createProgram(gl, vertexShader, fragmentShader)
    if (!program) return
    
    gl.useProgram(program)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    gl.clearColor(0.05, 0.08, 0.15, 1.0)
    
    state.value.gl = gl
    state.value.program = program
    
    setupEventListeners(canvas)
    resizeCanvas()
    render()
  }

  function resizeCanvas() {
    const canvas = canvasRef.value
    const container = canvas?.parentElement
    if (!canvas || !container || !state.value.gl) return
    
    const rect = container.getBoundingClientRect()
    canvas.width = rect.width
    canvas.height = rect.height
    state.value.gl.viewport(0, 0, canvas.width, canvas.height)
  }

  function setupEventListeners(canvas: HTMLCanvasElement) {
    canvas.addEventListener('mousedown', onMouseDown)
    canvas.addEventListener('mousemove', onMouseMove)
    canvas.addEventListener('mouseup', onMouseUp)
    canvas.addEventListener('mouseleave', onMouseUp)
    canvas.addEventListener('wheel', onWheel)
    window.addEventListener('resize', resizeCanvas)
  }

  function onMouseDown(e: MouseEvent) {
    state.value.isDragging = true
    state.value.lastMouse = { x: e.clientX, y: e.clientY }
  }

  function onMouseMove(e: MouseEvent) {
    if (!state.value.isDragging) return
    
    const dx = e.clientX - state.value.lastMouse.x
    const dy = e.clientY - state.value.lastMouse.y
    
    state.value.cameraRotation.y += dx * 0.01
    state.value.cameraRotation.x += dy * 0.01
    
    state.value.lastMouse = { x: e.clientX, y: e.clientY }
  }

  function onMouseUp() {
    state.value.isDragging = false
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault()
  }

  function getTemperatureColor(temp: number, minTemp: number = 80, maxTemp: number = 180): number[] {
    const normalized = (temp - minTemp) / (maxTemp - minTemp)
    
    if (normalized > 0.7) {
      return [1.0, 0.2, 0.0]
    } else if (normalized > 0.4) {
      return [1.0, 0.6, 0.0]
    } else {
      return [0.2, 0.6, 1.0]
    }
  }

  function createPipelineGeometry(): Float32Array {
    const geometryData: number[] = []
    const currentNodes = nodes()
    const currentSegments = segments()
    
    const nodeMap = new Map(currentNodes.map(n => [n.id, n]))
    
    for (const segment of currentSegments) {
      const fromNode = nodeMap.get(segment.from)
      const toNode = nodeMap.get(segment.to)
      
      if (!fromNode || !toNode) continue
      
      const tubeRadius = segment.diameter / 400
      const segments_count = 8
      const length_segments = 10
      
      for (let i = 0; i < length_segments; i++) {
        const t0 = i / length_segments
        const t1 = (i + 1) / length_segments
        
        const p0x = fromNode.x + (toNode.x - fromNode.x) * t0
        const p0y = fromNode.y + (toNode.y - fromNode.y) * t0
        const p0z = fromNode.z + (toNode.z - fromNode.z) * t0
        
        const p1x = fromNode.x + (toNode.x - fromNode.x) * t1
        const p1y = fromNode.y + (toNode.y - fromNode.y) * t1
        const p1z = fromNode.z + (toNode.z - fromNode.z) * t1
        
        const temp0 = segment.temperature[Math.min(i, segment.temperature.length - 1)]
        const temp1 = segment.temperature[Math.min(i + 1, segment.temperature.length - 1)]
        
        const dirX = p1x - p0x
        const dirY = p1y - p0y
        const dirZ = p1z - p0z
        
        const upX = 0, upY = 1, upZ = 0
        let rightX = upY * dirZ - upZ * dirY
        let rightY = upZ * dirX - upX * dirZ
        let rightZ = upX * dirY - upY * dirX
        const rightLen = Math.sqrt(rightX * rightX + rightY * rightY + rightZ * rightZ) || 1
        rightX /= rightLen
        rightY /= rightLen
        rightZ /= rightLen
        
        const upX2 = dirY * rightZ - dirZ * rightY
        const upY2 = dirZ * rightX - dirX * rightZ
        const upZ2 = dirX * rightY - dirY * rightX
        
        for (let j = 0; j < segments_count; j++) {
          const angle0 = (j / segments_count) * Math.PI * 2
          const angle1 = ((j + 1) % segments_count) / segments_count * Math.PI * 2
          
          const cos0 = Math.cos(angle0) * tubeRadius
          const sin0 = Math.sin(angle0) * tubeRadius
          const cos1 = Math.cos(angle1) * tubeRadius
          const sin1 = Math.sin(angle1) * tubeRadius
          
          const v0x = p0x + rightX * cos0 + upX2 * sin0
          const v0y = p0y + rightY * cos0 + upY2 * sin0
          const v0z = p0z + rightZ * cos0 + upZ2 * sin0
          
          const v1x = p0x + rightX * cos1 + upX2 * sin1
          const v1y = p0y + rightY * cos1 + upY2 * sin1
          const v1z = p0z + rightZ * cos1 + upZ2 * sin1
          
          const v2x = p1x + rightX * cos1 + upX2 * sin1
          const v2y = p1y + rightY * cos1 + upY2 * sin1
          const v2z = p1z + rightZ * cos1 + upZ2 * sin1
          
          const v3x = p1x + rightX * cos0 + upX2 * sin0
          const v3y = p1y + rightY * cos0 + upY2 * sin0
          const v3z = p1z + rightZ * cos0 + upZ2 * sin0
          
          const color0 = getTemperatureColor(temp0)
          const color1 = getTemperatureColor(temp1)
          
          geometryData.push(
            v0x, v0y, v0z, ...color0,
            v1x, v1y, v1z, ...color0,
            v2x, v2y, v2z, ...color1,
            v0x, v0y, v0z, ...color0,
            v2x, v2y, v2z, ...color1,
            v3x, v3y, v3z, ...color1
          )
        }
      }
    }
    
    for (const node of currentNodes) {
      const radius = node.type === 'source' ? 8 : node.type === 'consumer' ? 5 : 4
      const color: number[] = node.type === 'source' ? [1, 0.8, 0] :
                               node.type === 'consumer' ? [0.2, 0.8, 0.4] : [0.3, 0.5, 0.9]
      
      for (let i = 0; i < 20; i++) {
        const theta = (i / 20) * Math.PI * 2
        const phi = (i / 10) * Math.PI
        
        const x1 = node.x + radius * Math.sin(phi) * Math.cos(theta)
        const y1 = node.y + radius * Math.sin(phi) * Math.sin(theta)
        const z1 = node.z + radius * Math.cos(phi)
        
        const x2 = node.x + radius * Math.sin(phi + 0.3) * Math.cos(theta + 0.2)
        const y2 = node.y + radius * Math.sin(phi + 0.3) * Math.sin(theta + 0.2)
        const z2 = node.z + radius * Math.cos(phi + 0.3)
        
        geometryData.push(
          node.x, node.y, node.z, ...color,
          x1, y1, z1, ...color,
          x2, y2, z2, ...color
        )
      }
    }
    
    return new Float32Array(geometryData)
  }

  function render() {
    const gl = state.value.gl
    const program = state.value.program
    if (!gl || !program) return
    
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    
    const geometryData = createPipelineGeometry()
    
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, geometryData, gl.DYNAMIC_DRAW)
    
    const positionLoc = gl.getAttribLocation(program, 'aPosition')
    const colorLoc = gl.getAttribLocation(program, 'aColor')
    
    gl.enableVertexAttribArray(positionLoc)
    gl.vertexAttribPointer(positionLoc, 3, gl.FLOAT, false, 24, 0)
    gl.enableVertexAttribArray(colorLoc)
    gl.vertexAttribPointer(colorLoc, 3, gl.FLOAT, false, 24, 12)
    
    const projectionMatrix = createProjectionMatrix(gl.canvas.width / gl.canvas.height)
    const modelViewMatrix = createModelViewMatrix(
      state.value.cameraRotation.x,
      state.value.cameraRotation.y
    )
    
    const projectionLoc = gl.getUniformLocation(program, 'uProjectionMatrix')
    const modelViewLoc = gl.getUniformLocation(program, 'uModelViewMatrix')
    
    gl.uniformMatrix4fv(projectionLoc, false, projectionMatrix)
    gl.uniformMatrix4fv(modelViewLoc, false, modelViewMatrix)
    
    const vertexCount = geometryData.length / 6
    gl.drawArrays(gl.TRIANGLES, 0, vertexCount)
    
    gl.deleteBuffer(buffer)
    
    state.value.animationId = requestAnimationFrame(render)
  }

  function cleanup() {
    if (state.value.animationId) {
      cancelAnimationFrame(state.value.animationId)
    }
    const canvas = canvasRef.value
    if (canvas) {
      canvas.removeEventListener('mousedown', onMouseDown)
      canvas.removeEventListener('mousemove', onMouseMove)
      canvas.removeEventListener('mouseup', onMouseUp)
      canvas.removeEventListener('mouseleave', onMouseUp)
      canvas.removeEventListener('wheel', onWheel)
    }
  }

  onMounted(() => {
    initWebGL()
  })

  onUnmounted(() => {
    cleanup()
  })

  return {
    state
  }
}