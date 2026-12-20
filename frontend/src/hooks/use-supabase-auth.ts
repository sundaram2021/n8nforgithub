import { disconnectGitHub } from '@/lib/github-session';
import { toast } from './use-toast';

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
            (_, session) => {
                queryClient.setQueryData(['supabase', 'session'], session);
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
                },
            });
            if (error) throw error;
            return data;
        },
        onError: () => {
            toast({ title: 'Sign-in failed. Check the provider settings and retry.', variant: 'destructive' });
        },
    });

    const { mutate: signOut, isPending: isSigningOut } = useMutation({
        mutationFn: async () => {
            disconnectGitHub();
            const { error: signOutError } = await supabase.auth.signOut();
            if (signOutError) throw signOutError;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['supabase', 'session'] });
            navigate('/login');
        },
        onError: () => {
            toast({ title: 'Sign-out failed. Check your connection and try again.', variant: 'destructive' });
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