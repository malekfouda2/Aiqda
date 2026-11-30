import express from 'express';
import * as coursesController from './courses.controller.js';
import { authenticate, authenticateOptional, isInstructor, isAdmin } from '../../middlewares/auth.middleware.js';
import { uploadCourseThumbnail } from '../../middlewares/upload.middleware.js';

const router = express.Router();

router.get('/published', coursesController.getPublishedCourses);
router.get('/:id', authenticateOptional, coursesController.getCourseById);

router.use(authenticate);

router.get('/', isInstructor, coursesController.getAllCourses);
router.post('/', isInstructor, coursesController.createCourse);

router.get('/my/enrolled', coursesController.getEnrolledCourses);
router.get('/my/teaching', isInstructor, coursesController.getInstructorCourses);

router.put('/reorder', isInstructor, coursesController.reorderCourses);
router.put('/:id', isInstructor, coursesController.updateCourse);
router.post('/:id/thumbnail', isInstructor, uploadCourseThumbnail, coursesController.uploadCourseThumbnail);
router.delete('/:id/thumbnail', isInstructor, coursesController.removeCourseThumbnail);
router.post('/:id/submit-review', isInstructor, coursesController.submitCourseForReview);
router.patch('/:id/publish', isAdmin, coursesController.setCoursePublishState);
router.delete('/:id', isInstructor, coursesController.deleteCourse);
router.post('/:id/enroll', coursesController.enrollStudent);

export default router;
