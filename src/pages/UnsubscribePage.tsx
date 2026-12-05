// src/pages/UnsubscribePage.tsx — Vanessa
import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { newsletterService } from '@/features/newsletter/services/newsletterService';
import { adReminderService } from '@/features/adReminders/adReminderService';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

type Status = 'loading' | 'success' | 'error';

export default function UnsubscribePage() {
    const [searchParams] = useSearchParams();
    const [status, setStatus] = useState<Status>('loading');
    // ?type=ads : lien des e-mails de rappel publicitaire ; sans type : lien de la newsletter (inchangé)
    const isAds = searchParams.get('type') === 'ads';

    useEffect(() => {
        const run = async () => {
            const userId = searchParams.get('userId');
            const token = searchParams.get('token');
            if (!userId || !token) {
                setStatus('error');
                return;
            }
            try {
                if (isAds) await adReminderService.unsubscribe(userId, token);
                else await newsletterService.unsubscribe(userId, token);
                setStatus('success');
            } catch {
                setStatus('error');
            }
        };
        run();
    }, [searchParams, isAds]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
            <div className="w-full max-w-sm bg-white rounded-3xl p-8 text-center space-y-4">
                {status === 'loading' && <p className="text-sm text-gray-400">Traitement en cours...</p>}
                {status === 'success' && (
                    <>
                        <div className=""><CheckCircle2 className="w-11 h-11 text-ochre mx-auto" aria-hidden="true" /></div>
                        <p className="text-sm text-gray-700">{isAds ? 'Tu ne recevras plus de rappels sur les publicités. Tu peux les réactiver depuis ton profil.' : 'Tu ne recevras plus la newsletter de Vanessa.'}</p>
                    </>
                )}
                {status === 'error' && (
                    <>
                        <div className=""><AlertTriangle className="w-11 h-11 text-ochre mx-auto" aria-hidden="true" /></div>
                        <p className="text-sm text-gray-700">Lien invalide ou expiré.</p>
                    </>
                )}
                <Link to="/" className="text-ochre font-semibold hover:underline text-sm">
                    Retour à Vanessa
                </Link>
            </div>
        </div>
    );
}
