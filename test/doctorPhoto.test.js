import { beforeEach, describe, expect, it, vi } from 'vitest';

// Exercise the component's hook and event handler in the existing Node test environment.
const hooks = vi.hoisted(() => ({ states: [], index: 0 }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal();
  const useState = (initial) => {
    const index = hooks.index++;
    if (!(index in hooks.states)) hooks.states[index] = initial;
    const set = (next) => {
      hooks.states[index] = typeof next === 'function' ? next(hooks.states[index]) : next;
    };
    return [hooks.states[index], set];
  };
  const mocked = { ...actual.default, useState };
  globalThis.React = mocked;
  return { ...actual, default: mocked, useState };
});

import DoctorPhoto, { DEFAULT_DOCTOR_PHOTO } from '../src/components/DoctorPhoto.jsx';
import ThreadAvatar from '../src/components/chat/ThreadAvatar.jsx';
import { PersonCard } from '../src/components/detail/Detail.jsx';
import { cleanDoctorPhoto } from '../src/utils/doctorPhoto.js';
import { doctorImage } from '../src/consult/doctors.js';

const real = 'https://cdn.ayurmuni.test/doctors/real.jpg';
const second = 'https://cdn.ayurmuni.test/doctors/second.jpg';

function render(props) {
  hooks.index = 0;
  return DoctorPhoto(props);
}

beforeEach(() => {
  hooks.states = [];
  hooks.index = 0;
});

describe('shared doctor photo', () => {
  it('shows a real photo without default styling', () => {
    const img = render({ src: '  ' + real + '  ', className: 'hm-doc-card__photo', loading: 'lazy' });
    expect(img.type).toBe('img');
    expect(img.props.src).toBe(real);
    expect(img.props.className).toBe('hm-doc-card__photo');
    expect(img.props.loading).toBe('lazy');
    expect(img.props.alt).toBe('');
  });

  it.each([
    undefined, null, '', '   ', 'null', 'NULL', 'undefined',
    'https://cdn.ayurmuni.test/null',
    'https://cdn.ayurmuni.test/undefined',
    'https://example.com/doctor.png',
    'https://via.placeholder.com/150',
    'https://cdn.ayurmuni.test/Placeholder.png',
    'https://picsum.photos/200',
    {}, [],
  ])('shows the default illustration immediately for %j', (src) => {
    const img = render({ src });
    expect(img.props.src).toBe(DEFAULT_DOCTOR_PHOTO);
    expect(img.props.className).toContain('am-doctor-photo--default');
    expect(img.props.alt).toBe('');
    expect(img.props.onError).toBeUndefined();
  });

  it('switches to the default illustration when a photo fails to load', () => {
    const first = render({ src: real });
    first.props.onError();
    const failed = render({ src: real });
    expect(failed.props.src).toBe(DEFAULT_DOCTOR_PHOTO);
    expect(failed.props.className).toContain('am-doctor-photo--default');
    expect(failed.props.onError).toBeUndefined();

    const changed = render({ src: second });
    expect(changed.props.src).toBe(second);
    expect(changed.props.className).toBeUndefined();
  });

  it('tries a secondary photo before using the default', () => {
    expect(render({ src: 'null', fallbackSrc: second }).props.src).toBe(second);
    render({ src: real, fallbackSrc: second }).props.onError();
    const next = render({ src: real, fallbackSrc: second });
    expect(next.props.src).toBe(second);
    next.props.onError();
    expect(render({ src: real, fallbackSrc: second }).props.src).toBe(DEFAULT_DOCTOR_PHOTO);
  });

  it('skips placeholders and blank values to find another uploaded photo', () => {
    expect(cleanDoctorPhoto({ media_url: real })).toBe(real);
    expect(doctorImage({ profile_image: 'null', doctor_image: real })).toBe(real);
    expect(doctorImage({ profile_image: '   ', doctor_image: real })).toBe(real);
    expect(doctorImage({ cover_image: 'https://picsum.photos/200', doctor_image: real })).toBe(real);
    expect(doctorImage({ profile_image: 'placeholder.png', doctor: { doctor_image: second } })).toBe(second);
    expect(doctorImage({ doctor_image: 'null' })).toBe('');
  });

  it('uses the shared photo for chat threads and receipt doctors, but not patients', () => {
    const thread = ThreadAvatar({ name: 'Dr. Test', src: '' });
    expect(thread.props.children.type).toBe(DoctorPhoto);

    const find = (node) => {
      if (Array.isArray(node)) {
        for (const child of node) {
          const found = find(child);
          if (found) return found;
        }
        return null;
      }
      if (!node || typeof node !== 'object') return null;
      if (node.props?.className === 'dx-person__avatar') return node;
      return find(node.props?.children);
    };
    const avatar = (props) => find(PersonCard({ name: 'Test Person', ...props })).props.children;
    expect(avatar({ isDoctor: true }).type).toBe(DoctorPhoto);
    expect(avatar({ image: real }).props.src).toBe(real);
    expect(avatar({ image: real }).type).toBe('img');
    expect(avatar({})).toBe('TP');
  });
});
