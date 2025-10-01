import { useEffect } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setCurrentWorkflow, setLoading, setError, updateElements } from '../../redux/slices/workflow-slice';
import { supabase } from '@/lib/supabase-client';
import { Dispatch } from 'react';
import { AnyAction } from '@reduxjs/toolkit';
import { WorkflowSchema } from './types';


/**
 * Component to handle loading existing workflows from URL parameters
 * Place this component in your main workflow page to automatically load workflows
 */
export default function WorkflowLoader() {
    const dispatch = useDispatch();
    const [searchParams] = useSearchParams();
    const { workflowId } = useParams<{ workflowId?: string }>();
    const id = workflowId || searchParams.get('id');

    useEffect(() => {
        const loadWorkflow = async () => {
            if (!id) return;

            dispatch(setLoading(true));
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (!session) {
                    throw new Error('No active session');
                }

                const { data, error } = await supabase
                    .from('workflows')
                    .select('*')
                    .eq('id', id)
                    .eq('user_id', session.user.id)
                    .single();

                if (error) throw error;

                if (data) {
                    dispatch(setCurrentWorkflow(data));
                    // Also update elements separately to ensure proper synchronization
                    dispatch(updateElements(data.elements || []));
                } else {
                    throw new Error('Workflow not found');
                }
            } catch (error) {
                console.error('Error loading workflow:', error);
                dispatch(setError(`Failed to load workflow: ${error.message}`));
            } finally {
                dispatch(setLoading(false));
            }
        };

        loadWorkflow();
    }, [id, dispatch]);

    return null; // This component doesn't render anything
}

/**
 * Helper function to load a specific workflow by ID
 * Use this function to programmatically load workflows
 */
export async function loadWorkflowById(workflowId: string, dispatch: Dispatch<AnyAction>) {
    dispatch(setLoading(true));
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            throw new Error('No active session');
        }

        const { data, error } = await supabase
            .from('workflows')
            .select('*')
            .eq('id', workflowId)
            .eq('user_id', session.user.id)
            .single();

        if (error) throw error;

        if (data) {
            dispatch(setCurrentWorkflow(data));
            // Also update elements separately to ensure proper synchronization
            dispatch(updateElements(data.elements || []));
            return data;
        } else {
            throw new Error('Workflow not found');
        }
    } catch (error) {
        console.error('Error loading workflow:', error);
        dispatch(setError(`Failed to load workflow: ${error.message}`));
        throw error;
    } finally {
        dispatch(setLoading(false));
    }
}

/**
 * Helper function to get all workflows for the current user
 */
export async function getUserWorkflows() {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            throw new Error('No active session');
        }

        const { data, error } = await supabase
            .from('workflows')
            .select('id, name, repo_name, trigger_event, created_at, updated_at')
            .eq('user_id', session.user.id)
            .order('updated_at', { ascending: false });

        if (error) throw error;
        return data;
    } catch (error) {
        console.error('Error fetching workflows:', error);
        throw error;
    }
}