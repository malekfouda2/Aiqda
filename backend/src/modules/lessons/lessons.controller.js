import * as lessonsService from './lessons.service.js';
import { buildLessonAccessErrorBody, isLessonAccessError } from './lessonAccess.js';

export const createLesson = async (req, res) => {
  try {
    const lesson = await lessonsService.createLesson(req.body, req.user.id, req.user.role);
    res.status(201).json(lesson);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const uploadFile = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    const lesson = await lessonsService.uploadLessonFile(req.params.id, req.file, req.user.id, req.user.role);
    res.json(lesson);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const getLessonsByCourse = async (req, res) => {
  try {
    const lessons = await lessonsService.getLessonsByCourse(
      req.params.courseId,
      req.user?.id,
      req.user?.role
    );
    res.json(lessons);
  } catch (error) {
    res.status(404).json({ error: error.message });
  }
};

export const getLessonById = async (req, res) => {
  try {
    const result = await lessonsService.getLessonById(
      req.params.id,
      req.user?.id,
      req.user?.role
    );
    res.json(result);
  } catch (error) {
    const statusCode = isLessonAccessError(error) ? 403 : 404;
    res.status(statusCode).json(buildLessonAccessErrorBody(error));
  }
};

export const updateLesson = async (req, res) => {
  try {
    const lesson = await lessonsService.updateLesson(req.params.id, req.body, req.user.id, req.user.role);
    res.json(lesson);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const submitLessonForReview = async (req, res) => {
  try {
    const lesson = await lessonsService.submitLessonForReview(req.params.id, req.user.id, req.user.role);
    res.json(lesson);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const setLessonPublishState = async (req, res) => {
  try {
    const lesson = await lessonsService.setLessonPublishState(req.params.id, req.body.isPublished);
    res.json(lesson);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const deleteLesson = async (req, res) => {
  try {
    const result = await lessonsService.deleteLesson(req.params.id, req.user.id, req.user.role);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const reorderLessons = async (req, res) => {
  try {
    const lessons = await lessonsService.reorderLessons(
      req.params.courseId,
      req.body.lessonOrders,
      req.user.id,
      req.user.role
    );
    res.json(lessons);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const updateWatchProgress = async (req, res) => {
  try {
    const progress = await lessonsService.updateWatchProgress(
      req.params.id,
      req.user.id,
      req.body.watchPercentage,
      req.user.role
    );
    res.json(progress);
  } catch (error) {
    const statusCode = isLessonAccessError(error) ? 403 : 400;
    res.status(statusCode).json(buildLessonAccessErrorBody(error));
  }
};

export const getSecureVideoToken = async (req, res) => {
  try {
    const token = await lessonsService.getSecureVideoToken(req.params.id, req.user.id, req.user.role);
    res.json(token);
  } catch (error) {
    res.status(403).json(buildLessonAccessErrorBody(error));
  }
};

export const downloadFile = async (req, res) => {
  try {
    const { absolutePath, downloadName } = await lessonsService.getLessonFileDownload(
      req.params.id,
      req.user.id,
      req.user.role
    );

    res.download(absolutePath, downloadName);
  } catch (error) {
    const statusCode = isLessonAccessError(error)
      ? 403
      : error.message === 'Lesson not found'
        ? 404
        : 400;
    res.status(statusCode).json(buildLessonAccessErrorBody(error));
  }
};
