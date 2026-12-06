'use client';

import { useEffect, useRef, useState } from 'react';
import type { Group, Material } from 'three';
import { appearances, type Appearance } from '../lib/appearance';
import { reactions, type Reaction, type ReactionKind } from '../lib/character-reactions';


const palettes: Record<Appearance, [body: number, face: number, markings: number]> = {
  turtle: [0x9dc98b, 0xb9da98, 0x4b8054],
  rabbit: [0xe7d5ec, 0xf5ecf4, 0xb291ba],
  cat: [0xe6a668, 0xf8dfbd, 0xa6663e],
  fox: [0xec7841, 0xffefd2, 0x654049],
  sloth: [0xa18469, 0xeee0c6, 0x645447],
  goldfish: [0xffa23d, 0xffda83, 0xf27532],
  dog: [0xd9ac7c, 0xffe9ca, 0x8c563c],
  polarBear: [0xf4f6f1, 0xffffff, 0xc3d1ce],
  panda: [0xf2eddf, 0xfff6e6, 0x35323a],
  redPanda: [0xc66846, 0xffe3bf, 0x5b3e40],
  hamster: [0xe5ad72, 0xffeac5, 0xc78a60],
};

export default function CompanionAvatar({ size, reaction, appearance }: {
  size: number; reaction?: Reaction; appearance: Appearance;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pose = useRef({ size, reaction });
  const [ready, setReady] = useState(false);

  useEffect(() => { pose.current = { size, reaction }; }, [reaction, size]);

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const canvas = canvasRef.current;
    if (!canvas) return;

    void import('three').then(three => {
      if (cancelled) return;
      const renderer = new three.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const scene = new three.Scene();
      const turtle = appearance === 'turtle';
      const rabbit = appearance === 'rabbit';
      const fish = appearance === 'goldfish';
      const cat = appearance === 'cat';
      const fox = appearance === 'fox';
      const dog = appearance === 'dog';
      const sloth = appearance === 'sloth';
      const redPanda = appearance === 'redPanda';
      const masked = sloth || appearance === 'panda' || redPanda;
      const hamster = appearance === 'hamster';
      const [bodyColor, faceColor, markingColor] = palettes[appearance];
      const camera = new three.OrthographicCamera(-1.95, 1.95, 1.64, -1.64, 0.1, 30);
      camera.position.set(4, 2.7, 6);
      camera.lookAt(0, turtle ? 0.63 : fish ? 0.8 : 1.02, 0.16);
      scene.add(new three.HemisphereLight(0xfff8e7, 0x64866e, 2.2));
      const key = new three.DirectionalLight(0xfff2d9, 2.5);
      key.position.set(1, 4, 4);
      scene.add(key);
      const pet = new three.Group();
      scene.add(pet);

      const ball = new three.SphereGeometry(1, 24, 16);
      const paint = (color: number) => new three.MeshStandardMaterial({ color, roughness: 0.72 });
      const skin = paint(bodyColor);
      const lightSkin = paint(faceColor);
      const markings = paint(markingColor);
      const scute = paint(0x76a46c);
      const belly = paint(0xf3d79a);
      const eye = paint(0x26372d);
      const gleam = paint(0xfffcf3);
      const blush = paint(0xefa78f);
      const innerEar = paint(rabbit ? 0xe4a4be : 0xd98f82);
      const materials = [skin, lightSkin, markings, scute, belly, eye, gleam, blush, innerEar];
      const earShape = cat || fox ? new three.ConeGeometry(1, 1, 3) : undefined;
      let movingTail: Group | undefined;

      function sphere(parent: Group, material: Material, position: [number, number, number], axes: [number, number, number]) {
        const mesh = new three.Mesh(ball, material);
        mesh.position.set(...position);
        mesh.scale.set(...axes);
        parent.add(mesh);
        return mesh;
      }

      if (turtle) {
        sphere(pet, belly, [0, 0.38, -0.23], [0.84, 0.28, 1.02]);
        sphere(pet, markings, [0, 0.63, -0.28], [0.87, 0.57, 1.02]);
        sphere(pet, scute, [0, 1.12, -0.32], [0.37, 0.10, 0.42]);
        sphere(pet, skin, [0, 0.23, -1.31], [0.16, 0.12, 0.36]);
      } else if (fish) {
        sphere(pet, skin, [0, 0.78, -0.15], [0.53, 0.58, 0.93]);
        sphere(pet, lightSkin, [0, 0.55, 0.02], [0.45, 0.29, 0.68]);
        const dorsal = sphere(pet, markings, [0, 1.27, -0.18], [0.12, 0.28, 0.39]);
        dorsal.rotation.x = 0.35;
        const tail = new three.Group();
        tail.position.set(0.07, 0.81, -0.81);
        for (const side of [-1, 1]) {
          const fin = sphere(tail, markings, [0.05, side * 0.26, -0.36], [0.14, 0.29, 0.5]);
          fin.rotation.x = side * 0.67;
        }
        movingTail = tail;
        pet.add(tail);
      } else {
        sphere(pet, skin, [0, 0.55, -0.27], hamster ? [0.72, 0.64, 0.72] : [0.68, 0.55, 0.81]);
        sphere(pet, lightSkin, [0, 0.50, 0.24], [0.42, 0.39, 0.34]);
        if (rabbit) {
          sphere(pet, lightSkin, [0.24, 0.54, -1.0], [0.28, 0.26, 0.26]);
        } else if (fox || redPanda) {
          const tail = new three.Group();
          tail.position.set(0.35, 0.58, -0.68);
          tail.rotation.y = -0.55;
          const base = sphere(tail, skin, [0, 0.15, -0.46], [0.30, 0.25, 0.73]);
          base.rotation.x = 0.21;
          if (redPanda) {
            for (const z of [-0.27, -0.61, -0.9]) {
              sphere(tail, markings, [0, 0.14 - z * 0.1, z], [0.3 - Math.abs(z + 0.43) * 0.25, 0.24, 0.12]);
            }
          }
          sphere(tail, redPanda ? markings : lightSkin, [0, 0.27, -1.04], [0.17, 0.17, 0.2]);
          pet.add(tail);
        } else if (cat || dog) {
          const tail = sphere(pet, skin, [0.4, 0.61, -0.99], [0.15, 0.58, 0.16]);
          tail.rotation.x = -0.53;
          tail.rotation.z = -0.46;
          sphere(pet, lightSkin, [0.62, 1.03, -1.25], [0.15, 0.18, 0.15]);
        }
      }

      const head = new three.Group();
      head.position.set(0, turtle ? 0.62 : fish ? 0.84 : 1.01, turtle ? 0.97 : fish ? 0.47 : 0.52);
      pet.add(head);
      sphere(head, skin, [0, 0, 0], fish ? [0.49, 0.48, 0.54] : [0.56, 0.48, 0.48]);
      sphere(head, lightSkin, [0, masked ? -0.06 : -0.20, 0.19], masked ? [0.49, 0.35, 0.33] : [0.40, 0.25, 0.32]);
      if (dog || fox || masked || hamster || appearance === 'polarBear') {
        sphere(head, eye, [0, -0.093, 0.52], [0.067, 0.045, 0.033]);
      }
      const forefeet = [-1, 1].map(side => {
        if (turtle) {
          const plate = sphere(pet, scute, [side * 0.64, 0.92, -0.36], [0.26, 0.13, 0.4]);
          plate.rotation.z = -side * 0.5;
          sphere(pet, skin, [side * 0.62, 0.22, -0.91], [0.35, 0.16, 0.32]);
        } else if (!fish) {
          sphere(pet, masked ? markings : lightSkin, [side * 0.46, 0.20, -0.57], [0.28, 0.19, 0.31]);
          if (rabbit) {
            const ear = new three.Group();
            ear.position.set(side * 0.29, 0.73, -0.04);
            ear.rotation.z = -side * 0.18;
            sphere(ear, skin, [0, 0, 0], [0.17, 0.49, 0.17]);
            sphere(ear, innerEar, [0, 0.01, 0.125], [0.105, 0.35, 0.052]);
            head.add(ear);
          } else if (earShape) {
            const ear = new three.Mesh(earShape, fox ? markings : skin);
            ear.position.set(side * 0.37, 0.47, -0.03);
            ear.scale.set(0.29, 0.6, 0.24);
            ear.rotation.z = -side * 0.18;
            head.add(ear);
            const inner = new three.Mesh(earShape, innerEar);
            inner.position.set(side * 0.38, 0.46, 0.12);
            inner.scale.set(0.16, 0.34, 0.055);
            inner.rotation.z = ear.rotation.z;
            head.add(inner);
            for (const angle of cat ? [-0.15, 0.18] : []) {
              const whisker = sphere(head, lightSkin, [side * 0.39, -0.15 + angle * 0.19, 0.43], [0.22, 0.015, 0.014]);
              whisker.rotation.z = side * angle;
            }
          } else if (dog) {
            const ear = sphere(head, markings, [side * 0.47, 0.02, -0.04], [0.16, 0.34, 0.20]);
            ear.rotation.z = side * 0.3;
          } else if (!sloth) {
            const y = hamster ? 0.39 : 0.43;
            sphere(head, masked ? markings : skin, [side * 0.39, y, -0.02], [0.18, 0.17, 0.16]);
            sphere(head, hamster || redPanda ? innerEar : lightSkin, [side * 0.40, y + 0.005, 0.115], [0.10, 0.095, 0.045]);
          }
        }
        if (masked) {
          const patch = sphere(head, redPanda ? lightSkin : markings,
            [side * 0.26, redPanda ? 0.167 : 0.07, 0.39], [0.16, redPanda ? 0.085 : 0.18, 0.065]);
          patch.rotation.z = side * 0.32;
        }
        sphere(head, blush, [side * 0.34, -0.095, 0.365], [0.094, 0.041, 0.023]);
        const limb = new three.Group();
        limb.position.set(side * (fish ? 0.45 : turtle ? 0.58 : 0.36), fish ? 0.57 : 0.28, fish ? -0.17 : 0.48);
        if (turtle) sphere(limb, skin, [side * 0.27, -0.09, 0.16], [0.42, 0.15, 0.32]);
        else if (fish) {
          const fin = sphere(limb, markings, [side * 0.15, -0.06, -0.10], [0.26, 0.10, 0.25]);
          fin.rotation.z = -side * 0.3;
        } else if (sloth) {
          const arm = sphere(limb, markings, [side * 0.12, 0.11, 0.05], [0.15, 0.29, 0.15]);
          arm.rotation.z = -side * 0.35;
          sphere(limb, lightSkin, [side * 0.19, -0.1, 0.07], [0.11, 0.09, 0.11]);
        } else {
          sphere(limb, masked ? markings : lightSkin, [side * 0.08, -0.08, 0.08], [0.24, 0.16, 0.26]);
        }
        pet.add(limb);
        return limb;
      });
      const eyes = [-1, 1].map(side => {
        const group = new three.Group();
        group.position.set(side * 0.25, 0.09, 0.40);
        head.add(group);
        sphere(group, eye, [0, 0, 0], [0.085, 0.12, 0.045]);
        sphere(group, gleam, [0.02, 0.038, 0.039], [0.024, 0.03, 0.015]);
        return group;
      });
      const smile = new three.TubeGeometry(new three.QuadraticBezierCurve3(
        new three.Vector3(-0.09, -0.11, 0.487),
        new three.Vector3(0, -0.20, 0.52),
        new three.Vector3(0.09, -0.11, 0.487),
      ), 10, 0.012, 6);
      const mouth = new three.Mesh(smile, eye);
      head.add(mouth);
      const mouthOpen = sphere(head, eye, [0, -0.15, 0.508], [0.07, 0.022, 0.012]);
      const tears = [-1, 1].map(side =>
        sphere(head, gleam, [side * 0.25, -0.09, 0.446], [0.034, 0.062, 0.022]));

      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      let previous: Reaction | undefined;
      let reactedAt = 0;
      const render = (ms: number) => {
        const time = media.matches ? 0 : ms * 0.001;
        const current = pose.current;
        if (previous !== current.reaction) {
          previous = current.reaction;
          reactedAt = time;
        }
        const elapsed = time - reactedAt;
        const active = (kind: ReactionKind) => !media.matches && previous?.kind === kind &&
          (previous.ongoing || !reactions[kind].duration || elapsed * 1000 < reactions[kind].duration);
        const wave = active('wave');
        const talk = active('talk');
        const feed = active('feed');
        const play = active('play');
        const rest = active('rest');
        const laugh = active('laugh');
        const cry = active('cry');
        const think = active('think');
        const doze = active('doze');
        const jump = active('jump');
        const clap = active('clap');
        const heart = active('heart');
        const ease = (duration: number) => Math.sin(Math.PI * elapsed / duration);
        const blink = time % 5.3;
        const glance = time % 16;
        const glanceAmount = glance > 12 && glance < 14 ? Math.sin((glance - 12) * Math.PI / 2) * 0.32 : 0;
        pet.scale.setScalar(0.74 + Math.max(0, Math.min(1, (current.size - 26) / 30)) * 0.26);
        pet.position.y = jump ? Math.abs(Math.sin(elapsed * 5.6)) * ease(2.3) * 0.47
          : play || laugh ? Math.abs(Math.sin(elapsed * 8)) * ease(laugh ? 2.8 : 1.7) * 0.27
          : Math.sin(time * (doze ? 0.75 : 2)) * (fish ? 0.09 : 0.035);
        pet.rotation.y = Math.sin(time * (doze ? 0.3 : 0.9)) * 0.085;
        if (movingTail) movingTail.rotation.y = Math.sin(time * 7) * 0.28;
        const applause = clap ? 0.48 + Math.sin(elapsed * 18) * 0.28 : 0;
        forefeet[0].rotation.z = -applause;
        forefeet[1].rotation.z = wave ? Math.sin(elapsed * 8) * 0.28 + 0.48 : applause;
        for (const eyeGroup of eyes) eyeGroup.scale.y = doze ? 0.12 + (Math.sin(elapsed * 1.8) + 1) * 0.13
          : rest ? 1 - ease(2.7) * 0.9 : laugh || cry ? 0.36
            : blink > 5.08 ? 1 - Math.sin((blink - 5.08) / 0.22 * Math.PI) * 0.9 : 1;
        head.rotation.x = feed ? (0.11 + Math.sin(elapsed * 17) * 0.14) * ease(1.65)
          : doze ? 0.2 + Math.sin(elapsed * 1.8) * 0.14 : rest ? 0.18 * ease(2.7)
            : talk ? Math.sin(elapsed * 16) * 0.12 : Math.sin(time * 2) * 0.04;
        head.rotation.y = think ? Math.sin(elapsed * 1.7) * 0.24 : glanceAmount;
        head.rotation.z = think ? 0.15 + Math.sin(elapsed * 1.6) * 0.08 : heart ? 0.18 * ease(2.6) : 0;
        mouthOpen.visible = Boolean(talk || feed || laugh);
        mouthOpen.scale.y = laugh ? 0.042 : (Math.sin(elapsed * 16) + 1.5) * 0.014;
        mouth.visible = !mouthOpen.visible;
        mouth.scale.y = cry ? -1 : 1;
        mouth.position.y = cry ? -0.28 : 0;
        for (const tear of tears) {
          tear.visible = Boolean(cry);
          tear.position.y = -0.09 - (elapsed % 0.9) * 0.22;
        }
        renderer.render(scene, camera);
      };
      const resize = new ResizeObserver(() => {
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
        render(performance.now());
      });
      resize.observe(canvas);
      renderer.setAnimationLoop(render);
      const lose = () => { renderer.setAnimationLoop(null); setReady(false); };
      canvas.addEventListener('webglcontextlost', lose);
      setReady(true);
      dispose = () => {
        resize.disconnect();
        canvas.removeEventListener('webglcontextlost', lose);
        renderer.setAnimationLoop(null);
        renderer.forceContextLoss();
        renderer.dispose();
        ball.dispose();
        smile.dispose();
        earShape?.dispose();
        materials.forEach(material => material.dispose());
      };
    }).catch(() => { if (!cancelled) setReady(false); });

    return () => { cancelled = true; dispose?.(); };
  }, [appearance]);

  return <div className="avatar" aria-hidden="true">
    {!ready && <span style={{ fontSize: size }}>{appearances[appearance].icon}</span>}
    <canvas className={ready ? 'avatar-canvas' : 'avatar-canvas unavailable'} ref={canvasRef} />
  </div>;
}
