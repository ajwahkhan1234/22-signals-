import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const GlobeScene: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // --- Scene Setup ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000205);

    const camera = new THREE.PerspectiveCamera(
      40,
      window.innerWidth / window.innerHeight,
      0.1,
      3000
    );
    camera.position.set(0, 40, 110);
    camera.lookAt(0, 5, 0);

    const renderer = new THREE.WebGLRenderer({ 
      antialias: true, 
      alpha: true,
      powerPreference: "high-performance"
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ReinhardToneMapping;
    renderer.toneMappingExposure = 1.5;
    containerRef.current.appendChild(renderer.domElement);

    // --- Post Processing (Intense Bloom) ---
    const renderScene = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      2.2, // strength
      0.5, // radius
      0.1  // threshold
    );
    
    const composer = new EffectComposer(renderer);
    composer.addPass(renderScene);
    composer.addPass(bloomPass);

    // --- Shaders ---
    const globeVertexShader = `
      attribute float size;
      attribute vec3 customColor;
      varying vec3 vColor;
      uniform float uTime;
      
      void main() {
        vColor = customColor;
        vec3 pos = position;
        
        // Subtle organic movement
        float noise = sin(pos.y * 0.5 + uTime * 2.0) * 0.15;
        pos.x += noise;
        pos.z += noise;
        
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = size * (400.0 / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
      }
    `;

    const floorVertexShader = `
      attribute float size;
      attribute vec3 customColor;
      varying vec3 vColor;
      varying float vHeight;
      uniform float uTime;
      
      void main() {
        vColor = customColor;
        vec3 pos = position;
        float dist = length(pos.xz);
        
        // Ripple logic from user example: sin(dist * 0.5 - time * 2.5) * 2.5
        float freq = 0.5;
        float speed = 2.5;
        float amplitude = 2.5;
        
        // Subtle damping to blend edges smoothly
        float damping = exp(-dist * 0.015);
        
        // Central dip to match the "exact image" look
        float dip = -12.0 * exp(-(dist * dist) / 800.0);
        
        float wave = sin(dist * freq - uTime * speed) * amplitude * damping;
        float finalHeight = wave + dip;
        
        pos.y = -18.0 + finalHeight;
        vHeight = wave; // Pass wave height to fragment shader for color variation
        
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = size * (350.0 / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
      }
    `;

    const fragmentShader = `
      varying vec3 vColor;
      varying float vHeight;
      void main() {
        float r = distance(gl_PointCoord, vec2(0.5));
        if (r > 0.5) discard;
        
        // Height-based color intensity - more prominent for distinct waves
        float hFactor = (vHeight + 8.0) / 16.0; // Normalize height with more range
        vec3 color = mix(vColor * 0.3, vColor * 2.0, clamp(hFactor, 0.0, 1.0));
        
        float strength = 1.0 - (r * 2.0);
        strength = pow(strength, 3.0);
        gl_FragColor = vec4(color, strength);
      }
    `;

    // --- Particle Globe ---
    const globeRadius = 15;
    const globeParticlesCount = 45000;
    const globeGeometry = new THREE.BufferGeometry();
    const globePositions = new Float32Array(globeParticlesCount * 3);
    const globeColors = new Float32Array(globeParticlesCount * 3);
    const globeSizes = new Float32Array(globeParticlesCount);

    for (let i = 0; i < globeParticlesCount; i++) {
      const phi = Math.acos(-1 + (2 * i) / globeParticlesCount);
      const theta = Math.sqrt(globeParticlesCount * Math.PI) * phi;
      globePositions[i * 3] = globeRadius * Math.cos(theta) * Math.sin(phi);
      globePositions[i * 3 + 1] = globeRadius * Math.sin(theta) * Math.sin(phi);
      globePositions[i * 3 + 2] = globeRadius * Math.cos(phi);
      const color = new THREE.Color(0x00ffff);
      if (Math.random() > 0.85) color.setHex(0xffffff);
      globeColors[i * 3] = color.r;
      globeColors[i * 3 + 1] = color.g;
      globeColors[i * 3 + 2] = color.b;
      globeSizes[i] = Math.random() * 0.3 + 0.1;
    }

    globeGeometry.setAttribute('position', new THREE.BufferAttribute(globePositions, 3));
    globeGeometry.setAttribute('customColor', new THREE.BufferAttribute(globeColors, 3));
    globeGeometry.setAttribute('size', new THREE.BufferAttribute(globeSizes, 1));

    const globeMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: globeVertexShader,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float r = distance(gl_PointCoord, vec2(0.5));
          if (r > 0.5) discard;
          float strength = pow(1.0 - (r * 2.0), 3.0);
          gl_FragColor = vec4(vColor, strength);
        }
      `,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      transparent: true,
    });

    const globe = new THREE.Points(globeGeometry, globeMaterial);
    scene.add(globe);

    // --- Energy Tendrils ---
    const tendrilCount = 18;
    const tendrilGroup = new THREE.Group();
    const textureLoader = new THREE.TextureLoader();
    const cloudTexture = textureLoader.load('https://picsum.photos/seed/smoke/512/512?blur=10');

    for (let i = 0; i < tendrilCount; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cloudTexture,
        color: 0x00aaff,
        transparent: true,
        opacity: 0.25,
        blending: THREE.AdditiveBlending,
      }));
      sprite.scale.set(globeRadius * 3, globeRadius * 4, 1);
      sprite.position.set((Math.random() - 0.5) * 12, Math.random() * 12, (Math.random() - 0.5) * 12);
      tendrilGroup.add(sprite);
    }
    scene.add(tendrilGroup);

    // --- Core Glow ---
    const coreSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
    }));
    coreSprite.scale.set(globeRadius * 2.2, globeRadius * 2.2, 1);
    scene.add(coreSprite);

    // --- Ripple Floor (High Density) ---
    const floorParticlesCount = 150000;
    const floorGeometry = new THREE.BufferGeometry();
    const floorPositions = new Float32Array(floorParticlesCount * 3);
    const floorColors = new Float32Array(floorParticlesCount * 3);
    const floorSizes = new Float32Array(floorParticlesCount);

    const rings = 300;
    const particlesPerRing = Math.floor(floorParticlesCount / rings);
    const maxRadius = 180;

    for (let i = 0; i < floorParticlesCount; i++) {
      const ringIndex = Math.floor(i / particlesPerRing);
      const particleInRingIndex = i % particlesPerRing;
      const radius = (ringIndex / rings) * maxRadius + 8;
      const angle = (particleInRingIndex / particlesPerRing) * Math.PI * 2;
      floorPositions[i * 3] = Math.cos(angle) * radius;
      floorPositions[i * 3 + 1] = -18; 
      floorPositions[i * 3 + 2] = Math.sin(angle) * radius;
      const color = new THREE.Color(0x002288);
      const t = 1 - (radius / maxRadius);
      color.lerp(new THREE.Color(0x00ffff), t);
      floorColors[i * 3] = color.r;
      floorColors[i * 3 + 1] = color.g;
      floorColors[i * 3 + 2] = color.b;
      floorSizes[i] = 0.22 * t + 0.04;
    }

    floorGeometry.setAttribute('position', new THREE.BufferAttribute(floorPositions, 3));
    floorGeometry.setAttribute('customColor', new THREE.BufferAttribute(floorColors, 3));
    floorGeometry.setAttribute('size', new THREE.BufferAttribute(floorSizes, 1));

    const floorMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: floorVertexShader,
      fragmentShader: fragmentShader,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      transparent: true,
    });

    const floor = new THREE.Points(floorGeometry, floorMaterial);
    scene.add(floor);

    // --- Interaction ---
    let mouseX = 0, mouseY = 0;
    const handleMouseMove = (event: MouseEvent) => {
      mouseX = (event.clientX / window.innerWidth) * 2 - 1;
      mouseY = -(event.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener('mousemove', handleMouseMove);

    // --- Animation Loop ---
    const clock = new THREE.Clock();
    let animationFrameId: number;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const elapsedTime = clock.getElapsedTime();

      // Update Uniforms
      globeMaterial.uniforms.uTime.value = elapsedTime;
      floorMaterial.uniforms.uTime.value = elapsedTime;

      // Globe continuous rotation
      globe.rotation.y = elapsedTime * 0.08;

      // Tendrils movement
      tendrilGroup.children.forEach((sprite, i) => {
        const s = sprite as THREE.Sprite;
        s.position.y = 6 + Math.sin(elapsedTime * 0.6 + i) * 6;
        s.position.x += Math.sin(elapsedTime * 1.2 + i) * 0.03;
        s.rotation.z += 0.002 * (i % 2 === 0 ? 1 : -1);
        const scale = globeRadius * 3 * (1 + Math.sin(elapsedTime * 0.7 + i) * 0.15);
        s.scale.set(scale, scale * 1.6, 1);
      });

      // Camera parallax
      camera.position.x += (mouseX * 15 - camera.position.x) * 0.025;
      camera.position.y += (mouseY * 12 + 40 - camera.position.y) * 0.025;
      camera.lookAt(0, 8, 0);

      composer.render();
    };

    animate();

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
      if (containerRef.current) containerRef.current.removeChild(renderer.domElement);
      renderer.dispose();
      globeGeometry.dispose();
      globeMaterial.dispose();
      floorGeometry.dispose();
      floorMaterial.dispose();
      tendrilGroup.children.forEach(c => (c as THREE.Sprite).material.dispose());
      coreSprite.material.dispose();
    };
  }, []);

  return (
    <div 
      ref={containerRef} 
      className="fixed inset-0 w-full h-full overflow-hidden bg-[#000205]"
      id="globe-hero-container"
    />
  );
};

export default GlobeScene;




