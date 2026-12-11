// The kit form on the admin page (templates/admin/kit_form.html).
//
// Makes two JPEGs of each chosen photo, 1200 x 800 and 720 x 480, with the whole
// picture on a white background. Drawing it again also leaves out what phones
// hide in photos, such as where they were taken. See kitbaaz/photos.py.
const $ = (id) => document.getElementById(id);
const pick = $('photo-pick');
const large = $('photo-large');
const small = $('photo-small');
const preview = $('photo-preview');
const state = $('photo-state');
const save = $('kit-save');

function draw(source, w, h, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  const scale = Math.min(width / w, height / h);
  ctx.drawImage(source, (width - w * scale) / 2, (height - h * scale) / 2, w * scale, h * scale);
  return canvas;
}

const jpeg = (canvas, quality) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no JPEG'))), 'image/jpeg', quality));

function attach(input, blobs, name) {
  const files = new DataTransfer();
  for (const blob of blobs) files.items.add(new File([blob], name, { type: 'image/jpeg' }));
  input.files = files.files;
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const big = draw(img, img.naturalWidth, img.naturalHeight, 1200, 800);
    const little = draw(big, 1200, 800, 720, 480);
    const tiny = img.naturalWidth < 600 && img.naturalHeight < 400;
    return { large: await jpeg(big, 0.85), small: await jpeg(little, 0.82), tiny };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Saving waits until every chosen photo is ready.
let busy = 0;
const working = (change) => {
  busy += change;
  if (save) save.disabled = busy > 0;
};

if (pick && large && small && preview && state && save) {
  const savedPhoto = preview.getAttribute('src');
  pick.addEventListener('change', async () => {
    large.value = '';
    small.value = '';
    preview.hidden = !savedPhoto;
    if (savedPhoto) preview.src = savedPhoto;
    state.textContent = '';
    const file = pick.files?.[0];
    if (!file) return;

    working(1);
    state.textContent = 'ছবি তৈরি হচ্ছে…';
    try {
      const { large: bigJpeg, small: littleJpeg, tiny } = await shrink(file);
      attach(large, [bigJpeg], 'photo.jpg');
      attach(small, [littleJpeg], 'photo-small.jpg');
      preview.src = URL.createObjectURL(littleJpeg);
      preview.hidden = false;
      state.textContent = `${tiny ? 'ছবিটি ছোট, তাই ঝাপসা দেখাতে পারে। ' : ''}সেভ করলে এই ছবিটি ওয়েবসাইটে যাবে।`;
    } catch {
      large.value = '';
      small.value = '';
      pick.value = '';
      state.textContent = 'এই ছবিটি খোলা যায়নি। একটি JPG বা PNG ছবি দিন।';
    } finally {
      working(-1);
    }
  });
}

const morePick = $('more-pick');
const moreLarge = $('more-large');
const moreSmall = $('more-small');
const morePreview = $('more-preview');
const moreState = $('more-state');
if (morePick && moreLarge && moreSmall && morePreview && moreState) {
  morePick.addEventListener('change', async () => {
    moreLarge.value = '';
    moreSmall.value = '';
    morePreview.replaceChildren();
    moreState.textContent = '';
    const files = [...(morePick.files ?? [])];
    if (!files.length) return;
    if (files.length > Number(morePick.dataset.max)) {
      morePick.value = '';
      moreState.textContent = morePick.dataset.many ?? '';
      return;
    }

    working(1);
    moreState.textContent = 'ছবি তৈরি হচ্ছে…';
    try {
      const photos = [];
      for (const file of files) photos.push(await shrink(file)); // one at a time: phones have little memory
      attach(
        moreLarge,
        photos.map((p) => p.large),
        'photo.jpg',
      );
      attach(
        moreSmall,
        photos.map((p) => p.small),
        'photo-small.jpg',
      );
      for (const p of photos) {
        const img = new Image();
        img.src = URL.createObjectURL(p.small);
        img.alt = '';
        morePreview.append(img);
      }
      moreState.textContent = 'সেভ করলে এই ছবিগুলো ওয়েবসাইটে যাবে।';
    } catch {
      moreLarge.value = '';
      moreSmall.value = '';
      morePick.value = '';
      moreState.textContent = 'কোনো একটি ছবি খোলা যায়নি। JPG বা PNG ছবি দিন।';
    } finally {
      working(-1);
    }
  });
}
