export const loadOldPet = () => {
  if ((window as any).__ocmPetLoaded) return; (window as any).__ocmPetLoaded = true;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/pet/pet.css'; document.head.appendChild(l);
  const s = document.createElement('script'); s.src = '/pet/pet.js'; document.body.appendChild(s);
};

declare global { interface Window { OllieCodePet?: any } }
