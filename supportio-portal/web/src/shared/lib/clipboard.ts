import { toast } from 'react-toastify';

export async function copyText(text: string, message: string): Promise<void> {
  try {
    if (!navigator.clipboard) throw new Error('Clipboard access unavailable.');
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    toast.error(
      'Clipboard access is unavailable. Select and copy the text instead.',
    );
  }
}
