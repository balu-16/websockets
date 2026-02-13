import { useState, useEffect } from 'react';
import { UserCheck, UserX, Clock } from 'lucide-react';
import { supabase, Profile } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

interface FriendRequestItem {
    id: string;
    sender_id: string;
    sender: Profile;
    status: string;
    created_at: string;
}

interface FriendRequestsListProps {
    onAccept?: () => void;
}

export default function FriendRequestsList({ onAccept }: FriendRequestsListProps) {
    const { user } = useAuth();
    const [requests, setRequests] = useState<FriendRequestItem[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchRequests = async () => {
        if (!user) return;

        try {
            // 1. Fetch requests first (without joining profiles yet, to avoid FK error)
            const { data: requestsData, error: requestsError } = await supabase
                .from('friend_requests')
                .select('*')
                .eq('receiver_id', user.id)
                .eq('status', 'pending')
                .order('created_at', { ascending: false });

            if (requestsError) throw requestsError;

            const requests = requestsData || [];

            if (requests.length === 0) {
                setRequests([]);
                return;
            }

            // 2. Extract sender IDs
            const senderIds = requests.map(r => r.sender_id);

            // 3. Fetch profiles for these senders
            const { data: profilesData, error: profilesError } = await supabase
                .from('profiles')
                .select('*')
                .in('id', senderIds);

            if (profilesError) throw profilesError;

            // 4. Map profiles to requests
            const profilesMap = new Map(profilesData?.map(p => [p.id, p]));

            const joinedRequests = requests.map(req => ({
                ...req,
                sender: profilesMap.get(req.sender_id) || {
                    id: req.sender_id,
                    email: 'Unknown',
                    is_online: false,
                    last_seen: new Date().toISOString()
                } // Fallback if profile not found
            }));

            setRequests(joinedRequests);
        } catch (err) {
            console.error('Error fetching friend requests:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRequests();

        // Subscribe to realtime changes
        const subscription = supabase
            .channel('friend_requests_changes')
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'friend_requests',
                    filter: `receiver_id=eq.${user?.id}`,
                },
                () => {
                    fetchRequests();
                }
            )
            .subscribe();

        return () => {
            subscription.unsubscribe();
        };
    }, [user]);

    const handleResponse = async (requestId: string, senderId: string, accept: boolean) => {
        if (!user) return;

        try {
            if (accept) {
                // Update status
                const { error: updateError } = await supabase
                    .from('friend_requests')
                    .update({ status: 'accepted' })
                    .eq('id', requestId);

                if (updateError) throw updateError;

                // Add to friends table (bidirectional or single record? usually 2 records for easy querying or 1 with advanced queries. 
                // Based on MCP table list, friends has user_id and friend_id. Let's insert both directions for simplicity.)
                const { error: insertError } = await supabase
                    .from('friends')
                    .insert([
                        { user_id: user.id, friend_id: senderId },
                        { user_id: senderId, friend_id: user.id }
                    ]);

                if (insertError) {
                    // If duplicate key error, ignore?
                    // Or maybe just one record is enough if the logic handles it. 
                    // Let's stick to trying to insert.
                    console.error('Error adding friend record:', insertError);
                }

                if (onAccept) onAccept();
            } else {
                // Reject
                const { error } = await supabase
                    .from('friend_requests')
                    .update({ status: 'rejected' })
                    .eq('id', requestId);

                if (error) throw error;
            }

            // Refresh list
            fetchRequests();
        } catch (err) {
            console.error('Error responding to friend request:', err);
            alert('Failed to process request. Please try again.');
        }
    };

    if (loading) {
        return <div className="p-4 text-center text-gray-500">Loading requests...</div>;
    }

    if (requests.length === 0) {
        return (
            <div className="p-8 text-center text-gray-500">
                <Clock className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                <p>No pending requests</p>
            </div>
        );
    }

    return (
        <div className="space-y-4 max-h-96 overflow-y-auto p-2">
            {requests.map((req) => (
                <div key={req.id} className="bg-white p-3 rounded-lg shadow-sm border flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-primary-100 rounded-full flex items-center justify-center text-primary-600 font-bold">
                            {req.sender.display_name?.[0]?.toUpperCase() || req.sender.email?.[0]?.toUpperCase()}
                        </div>
                        <div>
                            <p className="font-medium text-gray-900">{req.sender.display_name || 'Unknown'}</p>
                            <p className="text-xs text-gray-500">{req.sender.email}</p>
                        </div>
                    </div>

                    <div className="flex gap-2">
                        <button
                            onClick={() => handleResponse(req.id, req.sender_id, true)}
                            className="p-1.5 bg-green-100 text-green-700 rounded-full hover:bg-green-200 transition"
                            title="Accept"
                        >
                            <UserCheck className="w-4 h-4" />
                        </button>
                        <button
                            onClick={() => handleResponse(req.id, req.sender_id, false)}
                            className="p-1.5 bg-red-100 text-red-700 rounded-full hover:bg-red-200 transition"
                            title="Reject"
                        >
                            <UserX className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            ))}
        </div>
    );
}
