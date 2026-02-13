import { useState } from 'react';
import { X, Search, UserPlus, Check } from 'lucide-react';
import { supabase, Profile } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

interface AddFriendModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function AddFriendModal({ isOpen, onClose }: AddFriendModalProps) {
    const { user } = useAuth();
    const [phoneNumber, setPhoneNumber] = useState('');
    const [loading, setLoading] = useState(false);
    const [searchResult, setSearchResult] = useState<Profile | null>(null);
    const [error, setError] = useState('');
    const [requestSent, setRequestSent] = useState(false);

    if (!isOpen) return null;

    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!phoneNumber.trim()) return;

        setLoading(true);
        setError('');
        setSearchResult(null);
        setRequestSent(false);

        try {
            // Search for user by phone number
            const { data, error } = await supabase
                .from('profiles')
                .select('*')
                .ilike('phone', `%${phoneNumber.trim()}%`)
                .limit(1)
                .maybeSingle();

            if (error) {
                if (error.code === 'PGRST116') {
                    setError('User not found with this phone number.');
                } else {
                    setError('Error searching for user.');
                    console.error(error);
                }
            } else if (data) {
                if (data.id === user?.id) {
                    setError('You cannot add yourself as a friend.');
                } else {
                    setSearchResult(data);
                }
            }
        } catch (err) {
            setError('An unexpected error occurred.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const sendFriendRequest = async () => {
        if (!searchResult || !user) return;

        setLoading(true);
        try {
            // Check if request already exists
            const { data: existingRequest } = await supabase
                .from('friend_requests')
                .select('*')
                .or(`and(sender_id.eq.${user.id},receiver_id.eq.${searchResult.id}),and(sender_id.eq.${searchResult.id},receiver_id.eq.${user.id})`)
                .single();

            if (existingRequest) {
                if (existingRequest.status === 'pending') {
                    setError('A pending request already exists.');
                } else if (existingRequest.status === 'accepted') {
                    setError('You are already friends.');
                } else {
                    // If rejected, maybe allow resending? For now just show error.
                    setError('Unable to send request.');
                }
                return;
            }

            // Check if already friends in friends table (double check)
            const { data: existingFriend } = await supabase
                .from('friends')
                .select('*')
                .or(`and(user_id.eq.${user.id},friend_id.eq.${searchResult.id}),and(user_id.eq.${searchResult.id},friend_id.eq.${user.id})`)
                .single();

            if (existingFriend) {
                setError('You are already friends.');
                return;
            }

            // Send request
            const { error: insertError } = await supabase
                .from('friend_requests')
                .insert({
                    sender_id: user.id,
                    receiver_id: searchResult.id,
                    status: 'pending'
                });

            if (insertError) throw insertError;

            setRequestSent(true);
        } catch (err) {
            console.error('Error sending friend request:', err);
            setError('Failed to send friend request.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden animate-fade-in-up">
                <div className="p-4 border-b flex items-center justify-between bg-primary-50">
                    <h2 className="text-lg font-semibold text-gray-800">Add New Friend</h2>
                    <button
                        onClick={onClose}
                        className="p-1 hover:bg-gray-200 rounded-full transition-colors"
                    >
                        <X className="w-5 h-5 text-gray-500" />
                    </button>
                </div>

                <div className="p-6">
                    <form onSubmit={handleSearch} className="mb-6">
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Phone Number
                        </label>
                        <div className="flex gap-2">
                            <input
                                type="tel"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                placeholder="Enter 10-digit phone number"
                                className="flex-1 px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                                pattern="[0-9]{10}"
                                title="Please enter a 10-digit phone number"
                                required
                            />
                            <button
                                type="submit"
                                disabled={loading}
                                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition disabled:opacity-50"
                            >
                                {loading ? <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div> : <Search className="w-5 h-5" />}
                            </button>
                        </div>
                        {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
                    </form>

                    {searchResult && (
                        <div className="bg-gray-50 rounded-lg p-4 flex items-center justify-between animate-fade-in">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 bg-primary-100 rounded-full flex items-center justify-center text-primary-600 font-bold text-xl">
                                    {searchResult.display_name?.[0]?.toUpperCase() || searchResult.email?.[0]?.toUpperCase()}
                                </div>
                                <div>
                                    <h3 className="font-semibold text-gray-900">{searchResult.display_name || 'User'}</h3>
                                    <p className="text-sm text-gray-500">{searchResult.email}</p>
                                </div>
                            </div>

                            {requestSent ? (
                                <button
                                    disabled
                                    className="px-3 py-1.5 bg-green-100 text-green-700 rounded-lg flex items-center gap-1 font-medium text-sm"
                                >
                                    <Check className="w-4 h-4" /> Sent
                                </button>
                            ) : (
                                <button
                                    onClick={sendFriendRequest}
                                    disabled={loading}
                                    className="px-3 py-1.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition flex items-center gap-1 text-sm font-medium disabled:opacity-50"
                                >
                                    <UserPlus className="w-4 h-4" /> Add
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
