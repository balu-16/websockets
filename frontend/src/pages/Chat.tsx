import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useWebSocket } from '../hooks/useWebSocket';
import { supabase, Conversation, Message, Profile } from '../lib/supabase';
import {
  WSNewMessageEvent,
  WSMessageDeliveredEvent,
  WSMessagesReadEvent,
  WSPendingMessagesEvent,
  WSTypingEvent,
  WSUserOnlineEvent,
  WSUserOfflineEvent,
  WSMessageSentAckEvent,
  MessageStatus,
} from '../types/websocket';
import {
  MessageCircle, Send, LogOut, User, Menu, Check, CheckCheck,
  Search, Users, Wifi, WifiOff, UserPlus, Bell
} from 'lucide-react';
import AddFriendModal from '../components/AddFriendModal';
import FriendRequestsList from '../components/FriendRequestsList';

export default function Chat() {
  const { user, profile, signOut } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Map<string, string[]>>(new Map());
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [showRequests, setShowRequests] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTypingRef = useRef<boolean>(false);

  // WebSocket event handlers
  const handleNewMessage = useCallback((event: WSNewMessageEvent) => {
    const msg = event.payload;

    setMessages(prev => {
      // Check for duplicates
      if (prev.some(m => m.id === msg.id || m.client_message_id === msg.client_message_id)) {
        return prev;
      }

      // Only add if it's for the active conversation
      if (activeConversation?.id === msg.conversation_id) {
        return [...prev, {
          id: msg.id,
          conversation_id: msg.conversation_id,
          sender_id: msg.sender_id,
          content: msg.content,
          message_type: msg.message_type,
          status: msg.status as MessageStatus,
          is_edited: false,
          created_at: msg.created_at,
          updated_at: msg.created_at,
          client_message_id: msg.client_message_id,
          sender: msg.sender as Profile | undefined,
        }];
      }
      return prev;
    });

    // Update conversation's last message
    setConversations(prev => prev.map(conv => {
      if (conv.id === msg.conversation_id) {
        return {
          ...conv,
          last_message: {
            id: msg.id,
            conversation_id: msg.conversation_id,
            sender_id: msg.sender_id,
            content: msg.content,
            message_type: msg.message_type,
            status: msg.status as MessageStatus,
            is_edited: false,
            created_at: msg.created_at,
            updated_at: msg.created_at,
          },
          updated_at: msg.created_at,
        };
      }
      return conv;
    }));
  }, [activeConversation?.id]);

  // Handle message sent acknowledgment - update temp ID to real ID
  const handleMessageSentAck = useCallback((event: WSMessageSentAckEvent) => {
    const { client_message_id, message_id, status } = event.payload;

    setMessages(prev => prev.map(msg => {
      // Match by client_message_id or temp ID pattern
      if (msg.client_message_id === client_message_id || msg.id === `temp-${client_message_id}`) {
        return {
          ...msg,
          id: message_id, // Replace temp ID with real database ID
          status: status as MessageStatus,
        };
      }
      return msg;
    }));
  }, []);

  const handleMessageDelivered = useCallback((event: WSMessageDeliveredEvent) => {
    setMessages(prev => prev.map(msg => {
      if (msg.id === event.payload.message_id) {
        return { ...msg, status: 'delivered' as MessageStatus, delivered_at: event.payload.delivered_at };
      }
      return msg;
    }));
  }, []);

  const handleMessagesRead = useCallback((event: WSMessagesReadEvent) => {
    setMessages(prev => prev.map(msg => {
      if (event.payload.message_ids.includes(msg.id)) {
        return { ...msg, status: 'read' as MessageStatus, read_at: event.payload.read_at };
      }
      return msg;
    }));
  }, []);

  const handlePendingMessages = useCallback((event: WSPendingMessagesEvent) => {
    const pendingMsgs = event.payload.messages;

    pendingMsgs.forEach(msg => {
      if (activeConversation?.id === msg.conversation_id) {
        setMessages(prev => {
          if (prev.some(m => m.id === msg.id)) return prev;

          const newMsg: Message = {
            id: msg.id,
            conversation_id: msg.conversation_id,
            sender_id: msg.sender_id,
            content: msg.content,
            message_type: msg.message_type,
            status: msg.status as MessageStatus,
            is_edited: false,
            created_at: msg.created_at,
            updated_at: msg.created_at,
            client_message_id: msg.client_message_id,
            sender: msg.sender as Profile | undefined,
          };

          // Insert in chronological order
          const newMessages = [...prev, newMsg].sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
          return newMessages;
        });
      }
    });
  }, [activeConversation?.id]);

  const handleTyping = useCallback((event: WSTypingEvent) => {
    const { conversation_id, user_id, is_typing } = event.payload;

    setTypingUsers(prev => {
      const newMap = new Map(prev);
      const current = newMap.get(conversation_id) || [];

      if (is_typing) {
        if (!current.includes(user_id)) {
          newMap.set(conversation_id, [...current, user_id]);
        }
      } else {
        newMap.set(conversation_id, current.filter(id => id !== user_id));
      }

      return newMap;
    });
  }, []);

  const handleUserOnline = useCallback((event: WSUserOnlineEvent) => {
    setOnlineUsers(prev => new Set([...prev, event.payload.user_id]));
  }, []);

  const handleUserOffline = useCallback((event: WSUserOfflineEvent) => {
    setOnlineUsers(prev => {
      const newSet = new Set(prev);
      newSet.delete(event.payload.user_id);
      return newSet;
    });
  }, []);

  // Initialize WebSocket
  const {
    isAuthenticated,
    connectionState,
    sendMessage: wsSendMessage,
    markAsRead,
    setTyping,
  } = useWebSocket({
    handlers: {
      onNewMessage: handleNewMessage,
      onMessageSentAck: handleMessageSentAck,
      onMessageDelivered: handleMessageDelivered,
      onMessagesRead: handleMessagesRead,
      onPendingMessages: handlePendingMessages,
      onTyping: handleTyping,
      onUserOnline: handleUserOnline,
      onUserOffline: handleUserOffline,
    },
  });

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Fetch conversations
  const fetchConversations = useCallback(async () => {
    console.log('[Chat] Fetching conversations...');
    if (!user) {
      console.log('[Chat] No user, skipping fetch');
      setLoading(false);
      return;
    }

    try {
      console.log('[Chat] Querying conversation_participants...');
      const { data: participations } = await supabase
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', user.id);

      if (!participations || participations.length === 0) {
        setConversations([]);
        setLoading(false);
        return;
      }

      const conversationIds = participations.map(p => p.conversation_id);

      // 1. Fetch conversations
      const { data: conversationsData } = await supabase
        .from('conversations')
        .select('*')
        .in('id', conversationIds)
        .order('updated_at', { ascending: false });

      if (conversationsData) {
        // 2. Fetch all participants for these conversations
        const { data: allParticipants } = await supabase
          .from('conversation_participants')
          .select('conversation_id, user_id')
          .in('conversation_id', conversationIds);

        // 3. Extract unique user IDs to fetch profiles
        const participantUserIds = Array.from(new Set(allParticipants?.map(p => p.user_id) || []));

        // 4. Fetch profiles
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, email, display_name, avatar_url, is_online, last_seen')
          .in('id', participantUserIds);

        const profilesMap = new Map(profilesData?.map(p => [p.id, p]));

        // 5. Fetch last messages
        // Since we can't easily do a lateral join in Supabase client without complex syntax that might fail,
        // we'll fetch last messages for each conversation or one big query if not too many.
        // For scalability, let's try one big query for messages in these conversations ordered by time
        // But limiting to 1 per conversation in simple SQL is hard without distinct on.
        // Let's stick to Promise.all for now as in original, but without the deep join fail.

        const conversationsWithDetails = await Promise.all(
          conversationsData.map(async (conv) => {
            // Get participants for this conversation
            const convParticipants = allParticipants?.filter(p => p.conversation_id === conv.id) || [];

            // Map to struct expected by UI
            const participantsWithProfiles = convParticipants.map(p => ({
              user_id: p.user_id,
              profiles: profilesMap.get(p.user_id) || null
            }));

            const { data: lastMessage } = await supabase
              .from('messages')
              .select('*')
              .eq('conversation_id', conv.id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();

            return {
              ...conv,
              conversation_participants: participantsWithProfiles,
              last_message: lastMessage
            } as Conversation;
          })
        );

        setConversations(conversationsWithDetails);

        // Initialize online users
        const onlineSet = new Set<string>();
        conversationsWithDetails.forEach(conv => {
          conv.conversation_participants?.forEach(p => {
            if (p.profiles?.is_online) {
              onlineSet.add(p.user_id);
            }
          });
        });
        setOnlineUsers(onlineSet);
      }
    } catch (err) {
      console.error('Error fetching conversations:', err);
    } finally {
      console.log('[Chat] fetchConversations finished, setLoading(false)');
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // Fetch messages when active conversation changes
  const fetchMessages = useCallback(async (conversationId: string) => {
    const { data } = await supabase
      .from('messages')
      .select(`
        *,
        sender:sender_id (id, email, display_name, avatar_url)
      `)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (data) {
      setMessages(data as Message[]);
    }
  }, []);

  useEffect(() => {
    if (activeConversation) {
      fetchMessages(activeConversation.id);
    }
  }, [activeConversation, fetchMessages]);

  // Track which message IDs we've already marked as read to prevent loops
  const markedAsReadRef = useRef<Set<string>>(new Set());

  // Mark messages as read when viewing conversation
  useEffect(() => {
    if (!activeConversation || !user || !isAuthenticated) return;

    const unreadMessages = messages
      .filter(m =>
        m.sender_id !== user.id &&
        m.status !== 'read' &&
        !markedAsReadRef.current.has(m.id)
      )
      .map(m => m.id);

    if (unreadMessages.length > 0) {
      // Add to tracked set before sending to prevent duplicates
      unreadMessages.forEach(id => markedAsReadRef.current.add(id));
      markAsRead(activeConversation.id, unreadMessages);
    }
  }, [activeConversation, messages, user, isAuthenticated, markAsRead]);

  // Clear the tracked set when changing conversations
  useEffect(() => {
    markedAsReadRef.current.clear();
  }, [activeConversation?.id]);

  // Handle send message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !activeConversation || !user || sendingMessage) return;

    const messageContent = newMessage.trim();
    setNewMessage('');
    setSendingMessage(true);

    // Send via WebSocket
    const clientMessageId = wsSendMessage(activeConversation.id, messageContent);

    if (clientMessageId) {
      // Optimistically add to UI
      const optimisticMessage: Message = {
        id: `temp-${clientMessageId}`,
        conversation_id: activeConversation.id,
        sender_id: user.id,
        content: messageContent,
        message_type: 'text',
        status: 'sent',
        is_edited: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        client_message_id: clientMessageId,
        sender: profile || undefined,
      };

      setMessages(prev => [...prev, optimisticMessage]);
    } else {
      // WebSocket not connected, fallback to REST API
      const { data, error } = await supabase.from('messages').insert({
        conversation_id: activeConversation.id,
        sender_id: user.id,
        content: messageContent,
        message_type: 'text',
        status: 'sent',
      }).select(`*, sender:sender_id (id, email, display_name, avatar_url)`).single();

      if (error) {
        console.error('Failed to send message:', error);
        setNewMessage(messageContent);
      } else if (data) {
        setMessages(prev => [...prev, data as Message]);
      }
    }

    setSendingMessage(false);

    // Clear typing indicator
    if (lastTypingRef.current) {
      setTyping(activeConversation.id, false);
      lastTypingRef.current = false;
    }
  };

  // Handle typing indicator
  const handleTypingInput = () => {
    if (!activeConversation || !isAuthenticated) return;

    // Send typing indicator
    if (!lastTypingRef.current) {
      setTyping(activeConversation.id, true);
      lastTypingRef.current = true;
    }

    // Clear previous timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Set new timeout to stop typing
    typingTimeoutRef.current = setTimeout(() => {
      if (activeConversation) {
        setTyping(activeConversation.id, false);
        lastTypingRef.current = false;
      }
    }, 2000);
  };

  // Search users
  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }

    const { data } = await supabase
      .from('profiles')
      .select('*')
      .or(`email.ilike.%${query}%,display_name.ilike.%${query}%`)
      .neq('id', user?.id)
      .limit(10);

    setSearchResults(data || []);
  };

  // Start conversation with user
  const startConversation = async (otherUser: Profile) => {
    if (!user) return;

    const { data: existingConv } = await supabase.rpc('find_or_create_direct_conversation', {
      other_user_id: otherUser.id,
    });

    if (existingConv) {
      await fetchConversations();

      // Manual fetch for the single conversation details
      const { data: convData } = await supabase
        .from('conversations')
        .select('*')
        .eq('id', existingConv)
        .single();

      if (convData) {
        // Fetch participants
        const { data: participants } = await supabase
          .from('conversation_participants')
          .select('user_id')
          .eq('conversation_id', existingConv);

        // Fetch profiles
        const userIds = participants?.map(p => p.user_id) || [];
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, email, display_name, avatar_url, is_online, last_seen')
          .in('id', userIds);

        const profilesMap = new Map(profiles?.map(p => [p.id, p]));

        const participantsWithProfiles = participants?.map(p => ({
          user_id: p.user_id,
          profiles: profilesMap.get(p.user_id) || null
        }));

        const fullConv = {
          ...convData,
          conversation_participants: participantsWithProfiles
        } as Conversation;

        setActiveConversation(fullConv);
      }
    }

    setShowSearch(false);
    setSearchQuery('');
    setSearchResults([]);
  };

  // Helper functions
  const getOtherParticipant = (conversation: Conversation): Profile | null => {
    const other = conversation.conversation_participants?.find(
      (p) => p.user_id !== user?.id
    );
    return other?.profiles || null;
  };

  const isUserOnline = (userId: string): boolean => {
    return onlineUsers.has(userId);
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatLastSeen = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();

    if (diff < 60000) return 'just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return date.toLocaleDateString();
  };

  const getMessageStatusIcon = (status: MessageStatus) => {
    switch (status) {
      case 'sent':
        return <Check className="w-4 h-4 text-gray-400" />;
      case 'delivered':
        return <CheckCheck className="w-4 h-4 text-gray-400" />;
      case 'read':
        return <CheckCheck className="w-4 h-4 text-blue-500" />;
      default:
        return null;
    }
  };

  const getTypingUsersForConversation = (conversationId: string): string[] => {
    return typingUsers.get(conversationId) || [];
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="h-screen flex bg-gray-100">
      {/* Sidebar */}
      <div className={`${sidebarOpen ? 'w-full md:w-96' : 'w-0'} bg-white border-r border-gray-200 flex flex-col transition-all duration-300 overflow-hidden ${activeConversation && !sidebarOpen ? 'hidden md:flex md:w-96' : ''}`}>
        {/* Header */}
        <div className="bg-primary-600 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary-400 rounded-full flex items-center justify-center">
              <User className="w-6 h-6" />
            </div>
            <div>
              <p className="font-medium">{profile?.display_name || profile?.email}</p>
              <p className="text-xs text-primary-200 flex items-center gap-1">
                {connectionState === 'authenticated' ? (
                  <><Wifi className="w-3 h-3" /> Connected</>
                ) : connectionState === 'reconnecting' ? (
                  <><WifiOff className="w-3 h-3" /> Reconnecting...</>
                ) : (
                  <><WifiOff className="w-3 h-3" /> Disconnected</>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddFriend(true)}
              className="p-2 hover:bg-primary-500 rounded-full transition"
              title="Add Friend"
            >
              <UserPlus className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowRequests(!showRequests)}
              className="p-2 hover:bg-primary-500 rounded-full transition relative"
              title="Friend Requests"
            >
              <Bell className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowSearch(!showSearch)}
              className="p-2 hover:bg-primary-500 rounded-full transition"
              title="Search Users"
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              onClick={signOut}
              className="p-2 hover:bg-primary-500 rounded-full transition"
              title="Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Friend Requests Panel */}
        {showRequests && (
          <div className="bg-gray-50 border-b p-4 animate-fade-in">
            <h3 className="text-sm font-semibold text-gray-500 mb-3 uppercase tracking-wider">Friend Requests</h3>
            <FriendRequestsList onAccept={() => {
              fetchConversations();
              // Optional: close panel or refresh counts
            }} />
          </div>
        )}

        {/* Search */}
        {showSearch && (
          <div className="p-3 border-b">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search by email or name..."
                className="w-full pl-10 pr-4 py-2 bg-gray-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            {searchResults.length > 0 && (
              <div className="mt-2 max-h-60 overflow-y-auto">
                {searchResults.map((result) => (
                  <button
                    key={result.id}
                    onClick={() => startConversation(result)}
                    className="w-full p-3 flex items-center gap-3 hover:bg-gray-50 rounded-lg transition"
                  >
                    <div className="relative">
                      <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center">
                        <User className="w-5 h-5 text-gray-500" />
                      </div>
                      {result.is_online && (
                        <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-white"></div>
                      )}
                    </div>
                    <div className="text-left">
                      <p className="font-medium">{result.display_name || result.email}</p>
                      <p className="text-sm text-gray-500">{result.email}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="p-8 text-center text-gray-500">
              <Users className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No conversations yet</p>
              <p className="text-sm mt-2">Search for users to start chatting!</p>
              <button
                onClick={() => setShowSearch(true)}
                className="mt-4 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 inline-flex items-center gap-2"
              >
                <Search className="w-4 h-4" />
                Find Users
              </button>
            </div>
          ) : (
            conversations.map((conv) => {
              const other = getOtherParticipant(conv);
              const isOnline = other ? isUserOnline(other.id) : false;
              return (
                <button
                  key={conv.id}
                  onClick={() => {
                    setActiveConversation(conv);
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  className={`w-full p-4 flex items-center gap-3 hover:bg-gray-50 border-b transition ${activeConversation?.id === conv.id ? 'bg-gray-100' : ''
                    }`}
                >
                  <div className="relative">
                    <div className="w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center">
                      <User className="w-6 h-6 text-gray-500" />
                    </div>
                    {isOnline && (
                      <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-white"></div>
                    )}
                  </div>
                  <div className="flex-1 text-left min-w-0">
                    <div className="flex justify-between items-center">
                      <p className="font-medium truncate">
                        {other?.display_name || other?.email || 'Unknown'}
                      </p>
                      {conv.last_message && (
                        <span className="text-xs text-gray-500">
                          {formatTime(conv.last_message.created_at)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-500 truncate">
                      {conv.last_message?.content || 'No messages yet'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div className={`flex-1 flex flex-col ${!activeConversation ? 'hidden md:flex' : 'flex'}`}>
        {activeConversation ? (
          <>
            {/* Chat Header */}
            <div className="bg-white border-b p-4 flex items-center gap-3">
              <button
                onClick={() => {
                  setSidebarOpen(true);
                  if (window.innerWidth < 768) setActiveConversation(null);
                }}
                className="md:hidden p-2 hover:bg-gray-100 rounded-full"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="relative">
                <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center">
                  <User className="w-5 h-5 text-gray-500" />
                </div>
                {getOtherParticipant(activeConversation) && isUserOnline(getOtherParticipant(activeConversation)!.id) && (
                  <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-white"></div>
                )}
              </div>
              <div className="flex-1">
                <p className="font-medium">
                  {getOtherParticipant(activeConversation)?.display_name ||
                    getOtherParticipant(activeConversation)?.email}
                </p>
                <p className="text-xs text-gray-500">
                  {getOtherParticipant(activeConversation) && isUserOnline(getOtherParticipant(activeConversation)!.id)
                    ? 'Online'
                    : `Last seen ${formatLastSeen(getOtherParticipant(activeConversation)?.last_seen || '')}`}
                </p>
              </div>
            </div>

            {/* Messages */}
            <div
              className="flex-1 overflow-y-auto p-4 space-y-2"
              style={{ backgroundColor: '#efeae2' }}
            >
              {messages.map((message) => {
                const isSent = message.sender_id === user?.id;
                return (
                  <div
                    key={message.id}
                    className={`flex ${isSent ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[70%] px-4 py-2 rounded-lg shadow-sm ${isSent
                        ? 'bg-[#d9fdd3] rounded-tr-none'
                        : 'bg-white rounded-tl-none'
                        }`}
                    >
                      <p className="break-words">{message.content}</p>
                      <div className="flex items-center justify-end gap-1 mt-1">
                        <span className="text-[10px] text-gray-500">
                          {formatTime(message.created_at)}
                        </span>
                        {isSent && getMessageStatusIcon(message.status)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Typing Indicator */}
              {getTypingUsersForConversation(activeConversation.id).length > 0 && (
                <div className="flex justify-start">
                  <div className="bg-white px-4 py-2 rounded-lg shadow-sm rounded-tl-none">
                    <div className="flex gap-1">
                      <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></span>
                      <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></span>
                      <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Message Input */}
            <form onSubmit={handleSendMessage} className="bg-white border-t p-4 flex items-center gap-3">
              <input
                type="text"
                value={newMessage}
                onChange={(e) => {
                  setNewMessage(e.target.value);
                  handleTypingInput();
                }}
                placeholder="Type a message..."
                className="flex-1 px-4 py-3 bg-gray-100 rounded-full focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              <button
                type="submit"
                disabled={!newMessage.trim() || sendingMessage}
                className="p-3 bg-primary-600 text-white rounded-full hover:bg-primary-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-5 h-5" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center bg-gray-50">
            <div className="text-center">
              <MessageCircle className="w-24 h-24 mx-auto mb-4 text-gray-300" />
              <h2 className="text-2xl font-medium text-gray-600">Welcome to Chat</h2>
              <p className="text-gray-500 mt-2">Select a conversation or search for users to start chatting</p>
            </div>
          </div>
        )}
      </div>

      <AddFriendModal
        isOpen={showAddFriend}
        onClose={() => setShowAddFriend(false)}
      />
    </div>
  );
}
