"use client"

import { supabase } from "@/lib/supabase-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useNavigate } from 'react-router-dom';
import { Session, User } from '@supabase/supabase-js';


export const useSupabaseAuth = () => {
    const queryClient = useQueryClient();
    const navigate = useNavigate();

    const {
        data: session,
        isLoading: isLoadingSession,
        isError: isErrorSession,
    } = useQuery<Session | null>({
        queryKey: ['supabase', 'session'],
        queryFn: async () => {
            const { data, error } = await supabase.auth.getSession();
            if (error) {
                throw new Error(error.message);
            }
            return data.session;
        },
        staleTime: Infinity,
    });

    useEffect(() => {
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            async (event, session) => {
                queryClient.setQueryData(['supabase', 'session'], session);
                
                // When a user signs in, save their GitHub token to the github_tokens table
                if (event === 'SIGNED_IN' && session?.user && session?.provider_token) {
                    try {
                        const { error } = await supabase
                            .from('github_tokens')
                            .upsert({
                                user_id: session.user.id,
                                access_token: session.provider_token,
                            }, {
                                onConflict: 'user_id'
                            });
                        
                        if (error) {
                            console.error('Error saving GitHub token:', error.message);
                        }
                    } catch (error) {
                        console.error('Error saving GitHub token to database:', error);
                    }
                }
            }
        );

        return () => {
            subscription.unsubscribe();
        };
    }, [queryClient]);

    const { mutate: signInWithGitHub, isPending: isSigningIn } = useMutation({
        mutationFn: async () => {
            const { data, error } = await supabase.auth.signInWithOAuth({
                provider: 'github',
                options: {
                    redirectTo: `${window.location.origin}/dashboard`,
                    scopes: 'admin:repo_hook,repo',
                },
            });
            if (error) throw error;
            return data;
        },
        onSuccess: async (data) => {
            // After successful GitHub sign-in, we'll handle token storage
            // The actual token saving will happen in the auth state change listener
        },
        onError: (error) => {
            console.error('Error signing in with GitHub:', error.message);
        },
    });

    const { mutate: signOut, isPending: isSigningOut } = useMutation({
        mutationFn: async () => {
            // First delete the user's token from github_tokens table
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user?.id) {
                const { error: deleteError } = await supabase
                    .from('github_tokens')
                    .delete()
                    .eq('user_id', session.user.id);
                
                if (deleteError) {
                    console.error('Error deleting GitHub token:', deleteError.message);
                }
            }
            
            // Then sign out from Supabase
            const { error: signOutError } = await supabase.auth.signOut();
            if (signOutError) throw signOutError;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['supabase', 'session'] });
            navigate('/login');
        },
        onError: (error) => {
            console.error('Error signing out:', error.message);
        },
    });

    const user: User | null = useMemo(() => session?.user ?? null, [session]);
    const isAuthenticated: boolean = useMemo(() => !!user, [user]);

    return {
        session,
        user,
        isAuthenticated,

        isLoadingSession,
        isErrorSession,
        isSigningIn,
        isSigningOut,
        signInWithGitHub,
        signOut,
    };
};