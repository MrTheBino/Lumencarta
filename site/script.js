// The day and night comparison on the landing page.
const slider = document.querySelector('#daynight');
const compare = document.querySelector('.compare');
const show = () => compare.style.setProperty('--split', `${slider.value}%`);
slider.addEventListener('input', show);
show();
