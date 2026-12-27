'use server';

/** Server action used by the feedback form. */

export interface FeedbackResult {
  rating?: number;
  comment?: string;
  success?: boolean;
  error?: string;
}

export async function submitFeedback(formData: FormData): Promise<FeedbackResult> {
  const rating = Number(formData.get('rating') ?? 0);
  const comment = String(formData.get('comment') ?? '').trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('Choose a rating between 1 and 5.');
  }
  if (comment.length > 400) {
    throw new Error('Keep the comment under 400 characters.');
  }

  return { rating, comment, success: true };
}
