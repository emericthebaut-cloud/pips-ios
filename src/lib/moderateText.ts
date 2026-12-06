import { supabase } from '@/lib/supabase';

export interface TextModerationResult {
  approved: boolean;
  reason?: string;
  error?: string;
}

export async function moderateText(text: string): Promise<TextModerationResult> {
  if (!supabase) {
    return { approved: true };
  }

  if (!text || text.trim().length === 0) {
    return { approved: true };
  }

  try {
    const { data, error } = await supabase.functions.invoke('moderate-text', {
      body: { text },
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
