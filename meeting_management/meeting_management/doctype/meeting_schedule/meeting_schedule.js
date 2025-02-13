// Copyright (c) 2023, FinByz Tech Pvt. Ltd. and contributors
// For license information, please see license.txt
// this.frm.add_fetch('contact', 'email_id', 'email_id');

cur_frm.set_query("contact", function () {
	return {
		query: "frappe.contacts.doctype.contact.contact.contact_query",
		filters: { link_doctype: cur_frm.doc.party_type, link_name: cur_frm.doc.party }
	};
});

frappe.ui.form.on('Meeting Schedule', {
	refresh: function (frm) {
		frm.trigger("meeting_address");

		frm.add_custom_button(__("Pre Meeting"), function () {
			frappe.model.open_mapped_doc({
				method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.make_pre_meeting",
				frm: frm
			})
		})
		if (frm.doc.meeting_id) {
			frm.add_custom_button(__("Start Meeting"), function () {
				frappe.call({
					method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.add_meeting_agendas",
					args: {
						meeting_id: frm.doc.meeting_id,
						source_name: frm.doc.name
					},
					callback: function (r) {
						if (!r.exc) {
							frappe.set_route("Form", "Meeting", frm.doc.meeting_id);
						}
					}
				});
			});

		} else {
			frm.add_custom_button(__("Start Meeting"), function () {
				frappe.model.open_mapped_doc({
					method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.make_meeting",
					frm: frm
				});
			});
		}


		frm.fields_dict.meeting_address.get_query = function (doc) {
			return {
				query: 'frappe.contacts.doctype.address.address.address_query',
				filters: {
					link_doctype: frm.doc.party_type,
					link_name: frm.doc.party
				}
			}
		};
		frm.fields_dict.meeting_party_representative.grid.get_field("contact").get_query = function (doc, cdt, cdn) {
			return {
				query: 'frappe.contacts.doctype.contact.contact.contact_query',
				filters: {
					link_doctype: frm.doc.party_type,
					link_name: frm.doc.party
				}
			}
		}

		// 	if (frm.doc.party_type != 'Contact'){
		//         frm.fields_dict.meeting_address.get_query = function (doc) {
		//             return {
		//                 query: 'frappe.contacts.doctype.address.address.address_query',
		//                 filters: {
		//                     link_doctype: frm.doc.party_type,
		//                     link_name: frm.doc.party
		//                 }
		//             }
		//         };
		//     }else{
		//         // Fetch 'Links' child table data from Contact doctype
		//         frappe.call({
		//             method: 'frappe.client.get',
		//             args: {
		//                 doctype: 'Contact',
		//                 name: frm.doc.party
		//             },
		//             callback: function(response) {
		//                 const contact = response.message;
		//                 if (contact && contact.links.length > 0) {
		//                     const dynamicLinks = contact.links.map(link => ({
		//                         link_doctype: link.link_doctype,
		//                         link_name: link.link_name
		//                     }));
		//                     // Apply dynamic links as filters for Address
		//                     frm.fields_dict.meeting_address.get_query = function(doc) {
		//                         return {
		//                             query: 'frappe.contacts.doctype.address.address.address_query',
		//                             filters: dynamicLinks[0]
		//                         };
		//                     };
		//                 } else {
		//                     console.log("No links found in the Contact's child table.");
		//                 }
		//             }
		//         });

		// }


	},
	onload: function (frm) {
		if (frm.is_new()) {
			if (frm.doc.scheduled_from && frm.doc.scheduled_to) {
				frappe.msgprint("Please add a scheduled From & To Time ")
			}
		}
		frm.set_query('state', function () {
			return {
				filters: {
					'country': frm.doc.country
				}
			};
		});

		frm.set_query('district', function () {
			return {
				filters: {
					'state': frm.doc.state
				}
			};
		});
	},
	after_workflow_action: function (frm) {
		if (frm.doc.workflow_state === "Meeting Rescheduled") {
			frm.set_value("scheduled_from", "")
			frm.set_value("scheduled_to", "")

		}
	},


	email_template: function (frm) {
		frm.call({
			method: "frappe.email.doctype.email_template.email_template.get_email_template",
			args: {
				template_name: frm.doc.email_template,
				doc: frm.doc
			},
			callback: function (r) {

				frm.set_value("invitation_message", r.message.message)

			}
		})
	},


	scheduled_from(frm) {
		if (frm.doc.scheduled_from && !frm.doc.scheduled_to) {
			// frm.set_value('scheduled_to',frm.doc.scheduled_from)
			frm.set_value('scheduled_to', frappe.datetime.get_datetime_as_string(frappe.datetime.str_to_obj(frm.doc.scheduled_from).setHours(frappe.datetime.str_to_obj(frm.doc.scheduled_from).getHours() + 1)))
		}
	},
	validate: function (frm) {


		frm.trigger("set_link_documents");
		// frm.trigger("contact_person_name")
		let datetime = frappe.datetime.global_date_format(frm.doc.scheduled_from).split(", ");
		let date = datetime[0] || '';
		let time = datetime[1] + "." || '';
		let sign = frappe.boot.user.email_signature || '';


		// Base message
		let message = `<p>Dear ${frm.doc.contact_person_name},</p>
			<p>Greetings from ${frm.doc.company}</p>
			<p>This is regarding the telephonic conversation that we had. The ${frm.doc.meeting_type} Meeting has been scheduled on ${date} at ${time}.</p>
			<p>In case of any changes in your schedule, we request you to inform us timely.</p>`;

		// Adding meeting agendas as points
		if (frm.doc.meeting_agendas && frm.doc.meeting_agendas.length > 0) {
			message += "<p>The meeting will cover the following agenda points:</p><ul>";
			frm.doc.meeting_agendas.forEach((agenda) => {
				message += `<li>${agenda.meeting_agenda}</li>`;
			});
			message += "</ul>";
		}

		// Adding the "Thanks & Regards" section with the full name of meeting_arranged_by
		if (frm.doc.meeting_arranged_by) {
			frappe.db.get_value('User', frm.doc.meeting_arranged_by, 'full_name', (r) => {
				if (r && r.full_name) {
					message += `<p>Thanks & Regards,</p><p>${r.full_name}</p>`;
					frm.set_value("invitation_message", message); // Set the final message
				} else {
					message += `<p>Thanks & Regards,</p><p>${sign}</p>`;
					frm.set_value("invitation_message", message); // Fallback to the user's signature
				}
			});
		} else {
			message += `<p>Thanks & Regards,</p><p>${sign}</p>`;
			frm.set_value("invitation_message", message); // Default case
		}
	},

	// contact_person_name: function (frm) {
	// 	if (frm.doc.contact || frm.doc.contact_person_name) {

	//     }
	// },

	// party_type: function (frm) {
	// 	frm.set_value('party', '');
	// 	frm.set_value('contact', '');
	// 	frm.set_value('organisation', '');
	// 	frm.set_value('contact_person_name', '');
	// 	frm.set_value('mobile_no', '');
	// 	frm.set_value('email_id', '');
	// 	frm.set_value('invitation_message', '');
	// },
	party: function (frm) {
		if (frm.doc.party) {
			frm.trigger("get_party_details");
			// frm.trigger("set_link_documents");
		}


		// if (frm.doc.party_type != 'Contact') {
		// 	frm.fields_dict.meeting_address.get_query = function (doc) {
		// 		return {
		// 			query: 'frappe.contacts.doctype.address.address.address_query',
		// 			filters: {
		// 				link_doctype: frm.doc.party_type,
		// 				link_name: frm.doc.party
		// 			}
		// 		}
		// 	};
		// } else {

		// 	// Fetch 'Links' child table data from Contact doctype
		// 	frappe.call({
		// 		method: 'frappe.client.get',
		// 		args: {
		// 			doctype: 'Contact',
		// 			name: frm.doc.party
		// 		},
		// 		callback: function (response) {
		// 			const contact = response.message;
		// 			if (contact && contact.links.length > 0) {
		// 				const dynamicLinks = contact.links.map(link => ({
		// 					link_doctype: link.link_doctype,
		// 					link_name: link.link_name
		// 				}));
		// 				// Apply dynamic links as filters for Address
		// 				frm.fields_dict.meeting_address.get_query = function (doc) {
		// 					return {
		// 						query: 'frappe.contacts.doctype.address.address.address_query',
		// 						filters: dynamicLinks[0]
		// 					};
		// 				};
		// 			} else {
		// 				console.log("No links found in the Contact's child table.");
		// 			}
		// 		}
		// 	});

		// }
	},
	meeting_address: function (frm) {

		if (frm.doc.meeting_address) {
			// Fetch the address details when the user selects a meeting address
			frappe.call({
				method: 'meeting_management.meeting_management.doctype.meeting.meeting.get_address_message',
				args: {
					meeting_address: frm.doc.meeting_address
				},
				callback: function (r) {
					if (r.message) {
						frm.set_df_property('meeting_details', 'options', r.message);
						frm.set_df_property("meeting_details", "hidden", 0)
					}
				}
			});
		} else {
			frm.set_df_property('meeting_details', 'options', "");
			frm.set_df_property("meeting_details", "hidden", 1)
		}
	},
	set_link_documents: function (frm) {
		if (frm.doc.party) {
			if (frm.doc.party_type == "Lead") {
				frm.set_value("lead", frm.doc.party)
			}
			else if (frm.doc.party_type == "Customer") {
				frm.set_value("customer", frm.doc.party)
			}
			else if (frm.doc.party_type == "Opportunity") {
				frm.set_value("opportunity", frm.doc.party)
			}
		}
	},
	get_party_details: function (frm) {
		frappe.call({
			method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.get_party_details",
			args: {
				party: frm.doc.party,
				party_type: frm.doc.party_type
			},
			callback: function (r) {
				if (r.message) {
					console.log(r);
					frm.set_value('contact', r.message.contact_person);
					frm.set_value('contact_person_name', r.message.contact_display);
					frm.set_value('mobile_no', r.message.contact_mobile);
					frm.set_value('email_id', r.message.contact_email);
					frm.set_value('organisation', r.message.organisation);
					frm.set_value('meeting_address', r.message.customer_address)
					frm.set_value('meeting_details', r.message.address_display)
				}
			}
		})
	},
	send_invitation: function (frm) {
		if (frm.is_dirty()) {
			frappe.throw("Please save the current document before proceeding.");
		} else {
			// Show the email account selection dialog
			frappe.call({
				method: 'frappe.client.get_list',
				args: {
					doctype: 'Email Account',
					filters: {
						enable_outgoing: 1  // Only fetch Gmail accounts
					},
					fields: ['name', 'email_id']
				},
				callback: function (response) {
					const emailAccounts = response.message;

					if (emailAccounts.length === 0) {
						frappe.msgprint('No Gmail email accounts found.');
						return;
					}

					// Show dialog to select an email account
					let dialog = new frappe.ui.Dialog({
						title: 'Select Email Account',
						fields: [
							{
								label: 'Email Account',
								fieldname: 'email_account',
								fieldtype: 'Link',
								options: 'Email Account',
								default: emailAccounts[0].name,
								filters: {
									enable_outgoing: 1
								},
								read_only: 0
							}
						],
						primary_action_label: 'Send Invitation',
						primary_action: function () {
							const selectedAccount = dialog.get_values().email_account;
							if (!selectedAccount) {
								frappe.msgprint('Please select an email account.');
								return;
							}
							// Call backend method to send the invitation
							frm.call('send_invitation', { email_account: selectedAccount })
								.then(() => {
									frappe.msgprint('Invitation sent successfully!');
									dialog.hide();
								})
								.catch(err => {
									frappe.msgprint('Error: ' + err.message);
									dialog.hide();
								});
						}
					});

					dialog.show();
				}
			});
		}
	}
});


