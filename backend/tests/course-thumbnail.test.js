import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import request from 'supertest';

import Course from '../src/modules/courses/course.model.js';
import { authHeader, createCourse, createUser, setupIntegrationSuite } from './helpers/integration.js';

const suite = setupIntegrationSuite();
const VALID_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7ZL2sAAAAASUVORK5CYII=',
  'base64'
);
const UPLOADS_ROOT = path.join(process.cwd(), 'uploads');

const fileExists = async (publicPath) => {
  try {
    await fs.access(path.join(UPLOADS_ROOT, publicPath.replace(/^\/uploads\//, '')));
    return true;
  } catch {
    return false;
  }
};

const uploadThumbnail = (token, courseId, buffer = VALID_PNG_BUFFER, filename = 'cover.png') =>
  request(suite.app)
    .post(`/api/courses/${courseId}/thumbnail`)
    .set(authHeader(token))
    .attach('image', buffer, { filename, contentType: 'image/png' });

test('creators can upload, replace, and remove their chapter thumbnail', async () => {
  const instructor = await createUser({ role: 'instructor' });
  const course = await createCourse({ instructorId: instructor.user._id, isPublished: false });

  const first = await uploadThumbnail(instructor.token, course._id);
  assert.equal(first.status, 200);
  assert.match(first.body.thumbnail, /^\/uploads\/course-thumbnails\//);
  assert.equal(await fileExists(first.body.thumbnail), true);

  const served = await request(suite.app).get(first.body.thumbnail);
  assert.equal(served.status, 200);

  const second = await uploadThumbnail(instructor.token, course._id);
  assert.equal(second.status, 200);
  assert.notEqual(second.body.thumbnail, first.body.thumbnail);
  assert.equal(await fileExists(first.body.thumbnail), false, 'old thumbnail file is cleaned up');

  const removed = await request(suite.app)
    .delete(`/api/courses/${course._id}/thumbnail`)
    .set(authHeader(instructor.token));
  assert.equal(removed.status, 200);
  assert.equal(removed.body.thumbnail, null);
  assert.equal(await fileExists(second.body.thumbnail), false);
});

test('a creator changing a live chapter thumbnail returns it to draft; admins do not', async () => {
  const admin = await createUser({ role: 'admin' });
  const instructor = await createUser({ role: 'instructor' });
  const course = await createCourse({ instructorId: instructor.user._id, isPublished: true });

  const adminUpload = await uploadThumbnail(admin.token, course._id);
  assert.equal(adminUpload.status, 200);
  let stored = await Course.findById(course._id).lean();
  assert.equal(stored.isPublished, true);
  assert.equal(stored.reviewStatus, 'published');

  const creatorUpload = await uploadThumbnail(instructor.token, course._id);
  assert.equal(creatorUpload.status, 200);
  stored = await Course.findById(course._id).lean();
  assert.equal(stored.isPublished, false);
  assert.equal(stored.reviewStatus, 'draft');
});

test('thumbnail uploads reject other creators, non-images, and direct URL writes', async () => {
  const owner = await createUser({ role: 'instructor' });
  const other = await createUser({ role: 'instructor' });
  const course = await createCourse({ instructorId: owner.user._id, isPublished: false });

  const forbidden = await uploadThumbnail(other.token, course._id);
  assert.equal(forbidden.status, 400);
  assert.equal(forbidden.body.error, 'Not authorized to update this course');

  const notImage = await uploadThumbnail(owner.token, course._id, Buffer.from('not an image'), 'cover.png');
  assert.equal(notImage.status, 400);

  const directWrite = await request(suite.app)
    .put(`/api/courses/${course._id}`)
    .set(authHeader(owner.token))
    .send({ title: 'Renamed', thumbnail: 'https://evil.example/x.png' });
  assert.equal(directWrite.status, 200);
  assert.equal(directWrite.body.thumbnail, null);
});
