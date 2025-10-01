import { v4 as uuidv4 } from 'uuid';
import { supabase } from '@/lib/supabase-client';
import { SaveWorkflowParams, SaveWorkflowResponse, WorkflowListItem, WorkflowSchema } from '@/components/worrkflow/types';
import { setCurrentWorkflow, updateElements } from '@/redux/slices/workflow-slice';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const loadWorkflowById = async (workflowId: string, dispatch: any): Promise<void> => {
  try {
    const workflow: WorkflowSchema = await loadWorkflow(workflowId);
    dispatch(setCurrentWorkflow(workflow));
    dispatch(updateElements(workflow.elements || [])); // Ensure elements are dispatched
  } catch (error) {
    console.error('Failed to load workflow:', error);
    throw error;
  }
};

/**
 * Helper function to save a workflow to Supabase with proper typing.
 * Saves the workflow with name, generated ID, node details (as JSONB), connections,
 * exact positions, repo name, isEditing (default false), and isNotificationStopped (default false).
 */
export async function saveWorkflow({
    name,
    repoName,
    triggerEvent,
    elements,
    userId,
    workflowId = uuidv4(), // Generate UUID if not provided (for new workflows)
}: SaveWorkflowParams): Promise<SaveWorkflowResponse> {
    try {
        // Fetch user ID from Supabase session if not provided
        if (!userId) {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error('No active session');
            userId = session.user.id;
        }

        // Check if user exists in github_tokens table
        const { data: tokenData, error: tokenError } = await supabase
            .from('github_tokens')
            .select('user_id')
            .eq('user_id', userId)
            .single();

        // If user doesn't exist in github_tokens, throw an error
        if (tokenError || !tokenData) {
            throw new Error('User not authenticated with GitHub. Please connect your GitHub account first.');
        }
        
        // Prepare data: elements as JSONB for storage
        const workflowData = {
            id: workflowId,
            user_id: userId,
            trigger_event: triggerEvent,
            name,
            repo_name: repoName,
            elements: elements, // Supabase will automatically handle JSONB conversion
            is_editing: false,
            is_notification_stopped: false,
        };

        // Upsert to handle create or update
        const { data, error } = await supabase
            .from('workflows')
            .upsert(workflowData, { onConflict: 'id' })
            .select()
            .single();

        if (error) throw error;

        return data as SaveWorkflowResponse;
    } catch (error) {
        console.error('Error saving workflow:', error);
        throw error;
    }
}

/**
 * Load a specific workflow by ID
 */
export async function loadWorkflow(workflowId: string): Promise<WorkflowSchema> {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('No active session');

        const { data, error } = await supabase
            .from('workflows')
            .select('*')
            .eq('id', workflowId)
            .eq('user_id', session.user.id)
            .single();

        if (error) throw error;
        if (!data) throw new Error('Workflow not found');

        return data as WorkflowSchema;
    } catch (error) {
        console.error('Error loading workflow:', error);
        throw error;
    }
}

/**
 * Get all workflows for the current user
 */
export async function getUserWorkflows(): Promise<WorkflowListItem[]> {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('No active session');

        const { data, error } = await supabase
            .from('workflows')
            .select('id, name, repo_name, trigger_event, created_at, updated_at')
            .eq('user_id', session.user.id)
            .order('name', { ascending: true });

        if (error) throw error;
        return data as WorkflowListItem[];
    } catch (error) {
        console.error('Error fetching workflows:', error);
        throw error;
    }
}

/**
 * Delete a workflow
 */
export async function deleteWorkflow(workflowId: string): Promise<void> {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('No active session');

        const { error } = await supabase
            .from('workflows')
            .delete()
            .eq('id', workflowId)
            .eq('user_id', session.user.id);

        if (error) throw error;
    } catch (error) {
        console.error('Error deleting workflow:', error);
        throw error;
    }
}

/**
 * Update workflow status (is_editing, is_notification_stopped)
 */
export async function updateWorkflowStatus(
    workflowId: string, 
    updates: { is_editing?: boolean; is_notification_stopped?: boolean }
): Promise<SaveWorkflowResponse> {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('No active session');

        const { data, error } = await supabase
            .from('workflows')
            .update(updates)
            .eq('id', workflowId)
            .eq('user_id', session.user.id)
            .select()
            .single();

        if (error) throw error;
        return data as SaveWorkflowResponse;
    } catch (error) {
        console.error('Error updating workflow status:', error);
        throw error;
    }
}

/**
 * Duplicate an existing workflow
 */
export async function duplicateWorkflow(
    workflowId: string, 
    newName: string
): Promise<SaveWorkflowResponse> {
    try {
        const existingWorkflow = await loadWorkflow(workflowId);
        
        return await saveWorkflow({
            name: newName,
            repoName: existingWorkflow.repo_name,
            triggerEvent: existingWorkflow.trigger_event,
            elements: existingWorkflow.elements,
            // workflowId will be auto-generated for new workflow
        });
    } catch (error) {
        console.error('Error duplicating workflow:', error);
        throw error;
    }
}