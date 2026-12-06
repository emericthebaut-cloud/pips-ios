import { supabase } from '@/lib/supabase';

export interface ModerationResult {
  approved: boolean;
  reason?: string;
  error?: string;
}

export async function moderateImage(base64Image: string): Promise<ModerationResult> {
  if (!supabase) {
    return { approved: true };
  }

  try {
    const { data, error } = await supabase.functions.invoke('moderate-image', {
      body: { image: base64Image },
    });

    if (error) {
      return { approved: true, error: error.message };
    }

    if (data && typeof data.approved === 'boolean') {
      return {
        approved: data.approved,
        reason: data.reason,
      };
    }

    return { approved: true, error: 'Unexpected response from moderation service' };
  } catch (err) {
    return { approved: true, error: err instanceof Error ? err.message : 'Network error' };
  }
}
