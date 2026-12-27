# Fish — product context

## Purpose

Six relatives or friends play a private, real-time game of Fish from separate browsers. The game is about memory, asking for cards, and making exact six-card declarations. The first team to five points wins immediately.

Players see an ask when it happens, then must remember it. The game provides no request history, including after reconnecting.

## Users and setting

The table must work for a confident regular, a first-time cousin, and someone playing one-handed on a phone. Players arrive through a shared invitation link, choose one of six seats, and may reconnect with the same browser. Nobody creates an account. Private hands must remain private.

## Primary journey

Create or join a room → wait in a six-seat lobby → host deals → ask or declare during normal play → resolve Fish/No Fish and its six-second counter window → complete forced declarations if a team empties → see the winner and rematch.

## Brand commitments

The product should feel like a professionally illustrated family card game. Use physical playing cards, tabletop materials, and playful original fish artwork as the visual source. Gameplay must dominate the screen. Avoid generic SaaS dashboards, glass surfaces, excessive rounded boxes, ornamental gradients, and decoration unrelated to a game action.

## Technical and accessibility constraints

React/Vite frontend and a single Socket.IO Node service. Keep all existing command names, state transitions, privacy boundaries, and production routes. Use local assets, responsive layouts, legible cards, visible focus, keyboard controls, reduced-motion support, and touch targets around 44px or larger.
