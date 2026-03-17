
import React, { useState, useRef } from 'react';
import { Task } from '../types';
import { CheckSquare, Clock, User, Plus, X, Check, Trash2, Paperclip, FileText, UploadCloud, Loader2, AlertTriangle, Download, FileSpreadsheet } from 'lucide-react';
import { uploadFileToServer } from '../services/apiService';
import { exportToCSV, exportToExcel } from '../services/exportService';

interface TasksProps {
    tasks?: Task[];
    onAddTask?: (task: Task) => void;
    onToggleTask?: (taskId: string) => void;
    onDeleteTask?: (taskId: string) => void;
    onUpdateTask?: (task: Task) => void;
    prefix?: string;  // Multi-Tenant Support
}

const Tasks: React.FC<TasksProps> = ({ tasks = [], onAddTask, onToggleTask, onDeleteTask, onUpdateTask, prefix = 'nexgen_' }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  
  // State for Delete Confirmation
  const [deleteConfirmationId, setDeleteConfirmationId] = useState<string | null>(null);
  
  const [newTask, setNewTask] = useState<Partial<Task>>({ priority: 'Medium', assignedTo: 'Admin' });
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  
  // Upload State for Details
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [taskError, setTaskError] = useState('');

  const handleSave = () => {
      if (!newTask.title?.trim()) {
          setTaskError('Bitte Titel eingeben');
          return;
      }
      setTaskError('');
      if (!onAddTask) return;
      onAddTask({
          id: `t-${Date.now()}`,
          title: newTask.title,
          description: newTask.description || '',
          assignedTo: newTask.assignedTo || 'Admin',
          dueDate: newTask.dueDate || new Date().toISOString().split('T')[0],
          priority: newTask.priority || 'Medium',
          completed: false,
          relatedEntityId: undefined,
          attachments: []
      });
      setIsModalOpen(false);
      setNewTask({ priority: 'Medium', assignedTo: 'Admin' });
  };

  const toggle = (id: string) => {
      if(onToggleTask) onToggleTask(id);
  }

  const openDetail = (task: Task) => {
      setSelectedTask(task);
      setIsDetailModalOpen(true);
  }

  // Triggered from Detail View
  const handleRequestDeleteFromDetail = () => {
      if (selectedTask) {
          setDeleteConfirmationId(selectedTask.id);
          // We keep detail modal open until confirmed, or we can close it. 
          // Let's keep it open so context is clear, the confirm modal will overlay.
      }
  }

  // Triggered from Card View
  const handleRequestDeleteFromCard = (id: string) => {
      setDeleteConfirmationId(id);
  }

  // Final Execution
  const confirmDelete = () => {
      if (deleteConfirmationId && onDeleteTask) {
          onDeleteTask(deleteConfirmationId);
          
          // If we deleted the task currently open in detail view, close detail view
          if (selectedTask && selectedTask.id === deleteConfirmationId) {
              setIsDetailModalOpen(false);
              setSelectedTask(null);
          }
      }
      setDeleteConfirmationId(null);
  }

  const handleUpdateSelected = () => {
      if (selectedTask && onUpdateTask) {
          onUpdateTask(selectedTask);
          setIsDetailModalOpen(false);
          setSelectedTask(null);
      }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files[0] && selectedTask) {
          setIsUploading(true);
          try {
              const file = e.target.files[0];
              const result = await uploadFileToServer(file, 'sonstiges', undefined, prefix);
              if (result && result.url) {
                  const updatedTask = {
                      ...selectedTask,
                      attachments: [...(selectedTask.attachments || []), result.url]
                  };
                  setSelectedTask(updatedTask);
                  // Optional: Auto-save immediately on upload
                  if(onUpdateTask) onUpdateTask(updatedTask);
              } else {
                  alert("Upload fehlgeschlagen.");
              }
          } catch (error) {
              console.error("Upload error", error);
              alert("Fehler beim Upload.");
          } finally {
              setIsUploading(false);
          }
      }
  };

  // Export functions
  const handleExport = (format: 'csv' | 'xlsx') => {
      const data = tasks.map(t => ({
          title: t.title,
          description: t.description || '',
          dueDate: t.dueDate,
          priority: t.priority === 'High' ? 'Hoch' : t.priority === 'Medium' ? 'Mittel' : 'Niedrig',
          status: t.completed ? 'Erledigt' : 'Offen',
          assignee: t.assignee || '',
          completed: t.completed
      }));
      
      if (format === 'csv') {
          exportToCSV('tasks', data, `Aufgaben_${new Date().toISOString().slice(0, 10)}`);
      } else {
          exportToExcel('tasks', data, `Aufgaben_${new Date().toISOString().slice(0, 10)}`, 'Aufgaben');
      }
  };

  return (
    <div className="space-y-6 animate-fade-in relative">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-800">Aufgaben & ToDos</h1>
        <div className="flex items-center gap-2">
            {/* Export Buttons */}
            <div className="hidden md:flex items-center bg-slate-100 rounded-lg px-1 py-1">
                <button
                    onClick={() => handleExport('csv')}
                    className="flex items-center px-3 py-1.5 text-green-700 hover:bg-green-50 rounded text-sm font-medium transition-colors"
                    title="Als CSV exportieren"
                >
                    <FileSpreadsheet className="w-4 h-4 mr-1" /> CSV
                </button>
                <button
                    onClick={() => handleExport('xlsx')}
                    className="flex items-center px-3 py-1.5 text-blue-700 hover:bg-blue-50 rounded text-sm font-medium transition-colors"
                    title="Als Excel exportieren"
                >
                    <Download className="w-4 h-4 mr-1" /> Excel
                </button>
            </div>
            <button onClick={() => setIsModalOpen(true)} className="bg-brand-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-700 shadow-sm flex items-center">
              <Plus className="w-4 h-4 mr-2" /> Aufgabe erstellen
            </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
         {/* Column: High Priority */}
         <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
            <h3 className="font-bold text-slate-700 mb-4 flex items-center">
              <div className="w-3 h-3 rounded-full bg-red-500 mr-2"></div> Priorität Hoch
            </h3>
            <div className="space-y-3">
               {tasks.filter(t => t.priority === 'High' && !t.completed).map(task => (
                 <TaskCard 
                    key={task.id} 
                    task={task} 
                    onToggle={() => toggle(task.id)} 
                    onClick={() => openDetail(task)}
                    onDelete={() => handleRequestDeleteFromCard(task.id)}
                 />
               ))}
               {tasks.filter(t => t.priority === 'High' && !t.completed).length === 0 && <EmptyState />}
            </div>
         </div>

         {/* Column: Medium */}
         <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
            <h3 className="font-bold text-slate-700 mb-4 flex items-center">
              <div className="w-3 h-3 rounded-full bg-orange-500 mr-2"></div> Priorität Mittel
            </h3>
            <div className="space-y-3">
               {tasks.filter(t => t.priority === 'Medium' && !t.completed).map(task => (
                 <TaskCard 
                    key={task.id} 
                    task={task} 
                    onToggle={() => toggle(task.id)} 
                    onClick={() => openDetail(task)}
                    onDelete={() => handleRequestDeleteFromCard(task.id)}
                 />
               ))}
               {tasks.filter(t => t.priority === 'Medium' && !t.completed).length === 0 && <EmptyState />}
            </div>
         </div>

         {/* Column: Low/Done */}
         <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
            <h3 className="font-bold text-slate-700 mb-4 flex items-center">
              <div className="w-3 h-3 rounded-full bg-blue-500 mr-2"></div> Priorität Niedrig / Erledigt
            </h3>
            <div className="space-y-3">
               {tasks.filter(t => t.priority === 'Low' && !t.completed).map(task => (
                 <TaskCard 
                    key={task.id} 
                    task={task} 
                    onToggle={() => toggle(task.id)} 
                    onClick={() => openDetail(task)}
                    onDelete={() => handleRequestDeleteFromCard(task.id)}
                 />
               ))}
               
               {/* Completed Section */}
               {tasks.some(t => t.completed) && (
                   <>
                    <div className="border-t border-slate-100 my-2 pt-2 text-xs font-bold text-slate-400 uppercase">Erledigt</div>
                    {tasks.filter(t => t.completed).map(task => (
                        <TaskCard 
                            key={task.id} 
                            task={task} 
                            onToggle={() => toggle(task.id)} 
                            onClick={() => openDetail(task)}
                            onDelete={() => handleRequestDeleteFromCard(task.id)}
                        />
                    ))}
                   </>
               )}
            </div>
         </div>
      </div>

      {/* CREATE Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
              <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                 <h3 className="font-bold text-slate-800">Neue Aufgabe</h3>
                 <button onClick={() => setIsModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <div className="p-6 space-y-4">
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Titel *</label>
                    <input type="text" className={`w-full rounded-lg ${taskError ? 'border-red-400 ring-1 ring-red-400' : 'border-slate-300'}`} placeholder="Aufgabe beschreiben" value={newTask.title || ''} onChange={e => { setNewTask({...newTask, title: e.target.value}); if(taskError) setTaskError(''); }} />
                    {taskError && <p className="text-red-500 text-xs mt-1">{taskError}</p>}
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Beschreibung</label>
                    <textarea className="w-full rounded-lg border-slate-300 h-24" placeholder="Details..." value={newTask.description || ''} onChange={e => setNewTask({...newTask, description: e.target.value})} />
                 </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                     <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Priorität</label>
                        <select className="w-full rounded-lg border-slate-300" value={newTask.priority} onChange={e => setNewTask({...newTask, priority: e.target.value as any})}>
                            <option value="Low">Niedrig</option>
                            <option value="Medium">Mittel</option>
                            <option value="High">Hoch</option>
                        </select>
                     </div>
                     <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Fällig am</label>
                        <input type="date" className="w-full rounded-lg border-slate-300" value={newTask.dueDate || ''} onChange={e => setNewTask({...newTask, dueDate: e.target.value})} />
                     </div>
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Zugewiesen an</label>
                    <input type="text" className="w-full rounded-lg border-slate-300" value={newTask.assignedTo || ''} onChange={e => setNewTask({...newTask, assignedTo: e.target.value})} />
                 </div>
                 <button onClick={handleSave} className="w-full bg-brand-600 text-white py-2 rounded-lg font-medium hover:bg-brand-700 mt-2">Speichern</button>
              </div>
           </div>
        </div>
      )}

      {/* DETAIL / EDIT Modal */}
      {isDetailModalOpen && selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
              <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                 <h3 className="font-bold text-slate-800">Aufgabe bearbeiten</h3>
                 <button onClick={() => setIsDetailModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <div className="p-6 overflow-y-auto space-y-6">
                 
                 {/* Main Info */}
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                     <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-500 mb-1">Titel</label>
                        <input 
                            type="text" 
                            className="w-full rounded-lg border-slate-300 font-bold" 
                            value={selectedTask.title} 
                            onChange={e => setSelectedTask({...selectedTask, title: e.target.value})} 
                        />
                     </div>
                     <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-500 mb-1">Beschreibung</label>
                        <textarea 
                            className="w-full rounded-lg border-slate-300 h-24" 
                            value={selectedTask.description || ''} 
                            onChange={e => setSelectedTask({...selectedTask, description: e.target.value})} 
                        />
                     </div>
                     <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Priorität</label>
                        <select 
                            className="w-full rounded-lg border-slate-300" 
                            value={selectedTask.priority} 
                            onChange={e => setSelectedTask({...selectedTask, priority: e.target.value as any})}
                        >
                            <option value="Low">Niedrig</option>
                            <option value="Medium">Mittel</option>
                            <option value="High">Hoch</option>
                        </select>
                     </div>
                     <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
                        <div className="flex items-center space-x-2 mt-1">
                            <input 
                                type="checkbox" 
                                className="w-5 h-5 text-brand-600 rounded border-gray-300 focus:ring-brand-500"
                                checked={selectedTask.completed}
                                onChange={e => setSelectedTask({...selectedTask, completed: e.target.checked})}
                            />
                            <span className="text-sm text-slate-700">{selectedTask.completed ? 'Erledigt' : 'Offen'}</span>
                        </div>
                     </div>
                     <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Fällig am</label>
                        <input 
                            type="date" 
                            className="w-full rounded-lg border-slate-300" 
                            value={selectedTask.dueDate} 
                            onChange={e => setSelectedTask({...selectedTask, dueDate: e.target.value})} 
                        />
                     </div>
                     <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Zugewiesen an</label>
                        <input 
                            type="text" 
                            className="w-full rounded-lg border-slate-300" 
                            value={selectedTask.assignedTo} 
                            onChange={e => setSelectedTask({...selectedTask, assignedTo: e.target.value})} 
                        />
                     </div>
                 </div>

                 {/* Attachments Section */}
                 <div className="border-t pt-4">
                     <h4 className="font-bold text-sm text-slate-800 mb-3 flex items-center">
                         <Paperclip className="w-4 h-4 mr-2" /> Anhänge & Dokumente
                     </h4>
                     
                     <div className="grid grid-cols-3 gap-3 mb-4">
                         {selectedTask.attachments?.map((url, idx) => {
                             const isImage = url.match(/\.(jpg|jpeg|png|gif|webp)$/i);
                             return (
                                 <div key={idx} className="relative group border rounded-lg overflow-hidden h-24 bg-slate-50 flex items-center justify-center">
                                     {isImage ? (
                                         <img src={url} alt="Attachment" className="w-full h-full object-cover" />
                                     ) : (
                                         <a href={url} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center text-slate-500 hover:text-brand-600">
                                             <FileText className="w-8 h-8 mb-1" />
                                             <span className="text-[10px] truncate max-w-full px-2">Dokument {idx+1}</span>
                                         </a>
                                     )}
                                     <button 
                                        onClick={() => {
                                            const newAttachments = selectedTask.attachments?.filter((_, i) => i !== idx);
                                            setSelectedTask({...selectedTask, attachments: newAttachments});
                                        }}
                                        className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                     >
                                         <X className="w-3 h-3" />
                                     </button>
                                 </div>
                             );
                         })}
                         
                         {/* Upload Button */}
                         <label className="cursor-pointer border-2 border-dashed border-slate-300 rounded-lg h-24 flex flex-col items-center justify-center text-slate-400 hover:bg-slate-50 hover:border-slate-400 transition-colors">
                             {isUploading ? <Loader2 className="w-6 h-6 animate-spin text-brand-600"/> : <UploadCloud className="w-6 h-6 mb-1" />}
                             <span className="text-xs">{isUploading ? 'Lädt...' : 'Hinzufügen'}</span>
                             <input 
                                type="file" 
                                className="hidden" 
                                ref={fileInputRef} 
                                onChange={handleFileUpload} 
                                disabled={isUploading}
                             />
                         </label>
                     </div>
                 </div>

              </div>
              <div className="p-4 border-t bg-slate-50 flex justify-between">
                 <button onClick={handleRequestDeleteFromDetail} className="text-red-600 hover:bg-red-50 px-4 py-2 rounded-lg text-sm font-medium flex items-center">
                     <Trash2 className="w-4 h-4 mr-2" /> Löschen
                 </button>
                 <div className="flex space-x-2">
                     <button onClick={() => setIsDetailModalOpen(false)} className="px-4 py-2 text-slate-600 hover:bg-white border border-transparent hover:border-slate-300 rounded-lg text-sm font-medium">Abbrechen</button>
                     <button onClick={handleUpdateSelected} className="bg-slate-900 text-white px-6 py-2 rounded-lg text-sm font-bold hover:bg-slate-800 shadow-sm">Speichern</button>
                 </div>
              </div>
           </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmationId && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden p-6 text-center">
                  <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <AlertTriangle className="w-6 h-6 text-red-600" />
                  </div>
                  <h3 className="font-bold text-lg text-slate-800 mb-2">Aufgabe löschen?</h3>
                  <p className="text-sm text-slate-600 mb-6">
                      Möchten Sie diese Aufgabe wirklich unwiderruflich löschen?
                  </p>
                  <div className="flex space-x-3 justify-center">
                      <button 
                        onClick={() => setDeleteConfirmationId(null)}
                        className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium"
                      >
                          Abbrechen
                      </button>
                      <button 
                        onClick={confirmDelete}
                        className="px-6 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold shadow-md"
                      >
                          Ja, Löschen
                      </button>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};

const TaskCard: React.FC<{task: Task, onToggle: () => void, onClick: () => void, onDelete: () => void}> = ({ task, onToggle, onClick, onDelete }) => (
  <div onClick={onClick} className={`p-3 rounded-lg border hover:shadow-md transition-all cursor-pointer group relative ${task.completed ? 'bg-slate-50 border-slate-100 opacity-60' : 'bg-white border-slate-200'}`}>
     
     {/* Delete Button (Always Visible) */}
     <button 
        onClick={(e) => { 
            e.stopPropagation(); 
            e.preventDefault();
            onDelete(); 
        }}
        className="absolute top-2 right-2 text-slate-400 hover:text-red-500 hover:bg-slate-100 p-2 rounded-full transition-colors z-10"
        title="Aufgabe löschen"
     >
         <Trash2 size={16} />
     </button>

     <div className="flex justify-between items-start mb-2 pr-8">
       <span className={`text-sm font-semibold line-clamp-2 ${task.completed ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{task.title}</span>
       <button onClick={(e) => { e.stopPropagation(); onToggle(); }} className={`hover:scale-110 transition-transform ${task.completed ? 'text-green-600' : 'text-slate-300 hover:text-green-600'}`}>
         {task.completed ? <Check size={18} /> : <CheckSquare size={18} />}
       </button>
     </div>
     
     {/* Description Preview */}
     {task.description && (
         <p className="text-xs text-slate-500 line-clamp-2 mb-2">{task.description}</p>
     )}

     <div className="flex items-center justify-between text-xs text-slate-500 mt-2">
        <div className="flex items-center">
           <User size={12} className="mr-1" /> {task.assignedTo.split(' ')[0]}
        </div>
        <div className="flex items-center space-x-2">
            {task.attachments && task.attachments.length > 0 && (
                <span className="flex items-center text-brand-600 bg-brand-50 px-1.5 py-0.5 rounded" title="Anhänge">
                    <Paperclip size={10} className="mr-1"/> {task.attachments.length}
                </span>
            )}
            <div className="flex items-center bg-white px-2 py-0.5 rounded border border-slate-100">
               <Clock size={12} className="mr-1" /> {task.dueDate}
            </div>
        </div>
     </div>
  </div>
);

const EmptyState = () => (
  <div className="py-8 text-center text-slate-400 text-sm border-2 border-dashed border-slate-100 rounded-lg">
    Keine Aufgaben.
  </div>
);

export default Tasks;
